import type { RunnableConfig } from "@langchain/core/runnables";
import {
  BaseCheckpointSaver,
  WRITES_IDX_MAP,
  type ChannelVersions,
  type Checkpoint,
  type CheckpointListOptions,
  type CheckpointMetadata,
  type CheckpointPendingWrite,
  type CheckpointTuple,
  type PendingWrite,
} from "@langchain/langgraph-checkpoint";
import { getDb } from "../db/client.js";

interface CheckpointRow {
  thread_id: string;
  checkpoint_ns: string;
  checkpoint_id: string;
  parent_checkpoint_id: string | null;
  checkpoint_type: string;
  checkpoint_data: string;
  metadata_type: string;
  metadata_data: string;
  created_at: string | Date;
}

interface WriteRow {
  task_id: string;
  idx: number;
  channel: string;
  value_type: string;
  value_data: string;
}

function encodeBytes(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function decodeBytes(encoded: string): Buffer {
  return Buffer.from(encoded, "base64");
}

export class ZekaPostgresCheckpointSaver extends BaseCheckpointSaver {
  private async serialize(value: unknown): Promise<[string, string]> {
    const [type, bytes] = await Promise.resolve(this.serde.dumpsTyped(value));
    return [type, encodeBytes(bytes)];
  }

  private async deserialize<T>(type: string, encoded: string): Promise<T> {
    const value = await Promise.resolve(this.serde.loadsTyped(type, decodeBytes(encoded)));
    return value as T;
  }

  private async buildTuple(row: CheckpointRow): Promise<CheckpointTuple> {
    const db = getDb();
    const [checkpoint, metadata, writesResult] = await Promise.all([
      this.deserialize<Checkpoint>(row.checkpoint_type, row.checkpoint_data),
      this.deserialize<CheckpointMetadata>(row.metadata_type, row.metadata_data),
      db.query<WriteRow>(
        `SELECT task_id, idx, channel, value_type, value_data
         FROM langgraph_checkpoint_writes
         WHERE thread_id = $1 AND checkpoint_ns = $2 AND checkpoint_id = $3
         ORDER BY task_id, idx`,
        [row.thread_id, row.checkpoint_ns, row.checkpoint_id]
      ),
    ]);

    const pendingWrites: CheckpointPendingWrite[] = await Promise.all(
      writesResult.rows.map(async (w) => {
        const value = await this.deserialize<unknown>(w.value_type, w.value_data);
        return [w.task_id, w.channel, value] as CheckpointPendingWrite;
      })
    );

    const parentConfig: RunnableConfig | undefined = row.parent_checkpoint_id
      ? {
          configurable: {
            thread_id: row.thread_id,
            checkpoint_ns: row.checkpoint_ns,
            checkpoint_id: row.parent_checkpoint_id,
          },
        }
      : undefined;

    return {
      config: {
        configurable: {
          thread_id: row.thread_id,
          checkpoint_ns: row.checkpoint_ns,
          checkpoint_id: row.checkpoint_id,
        },
      },
      checkpoint,
      metadata,
      parentConfig,
      pendingWrites,
    };
  }

  async getTuple(config: RunnableConfig): Promise<CheckpointTuple | undefined> {
    const threadId = config.configurable?.thread_id as string | undefined;
    if (!threadId) {
      return undefined;
    }
    const checkpointNs = (config.configurable?.checkpoint_ns as string | undefined) ?? "";
    const checkpointId = config.configurable?.checkpoint_id as string | undefined;

    const db = getDb();
    const result = checkpointId
      ? await db.query<CheckpointRow>(
          `SELECT thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
                  checkpoint_type, checkpoint_data, metadata_type, metadata_data, created_at
           FROM langgraph_checkpoints
           WHERE thread_id = $1 AND checkpoint_ns = $2 AND checkpoint_id = $3`,
          [threadId, checkpointNs, checkpointId]
        )
      : await db.query<CheckpointRow>(
          `SELECT thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
                  checkpoint_type, checkpoint_data, metadata_type, metadata_data, created_at
           FROM langgraph_checkpoints
           WHERE thread_id = $1 AND checkpoint_ns = $2
           ORDER BY created_at DESC, checkpoint_id DESC
           LIMIT 1`,
          [threadId, checkpointNs]
        );

    const row = result.rows[0];
    if (!row) {
      return undefined;
    }
    return this.buildTuple(row);
  }

  async *list(
    config: RunnableConfig,
    options?: CheckpointListOptions
  ): AsyncGenerator<CheckpointTuple> {
    const threadId = config.configurable?.thread_id as string | undefined;
    const checkpointNs = config.configurable?.checkpoint_ns as string | undefined;
    const beforeId = options?.before?.configurable?.checkpoint_id as string | undefined;
    const limit = options?.limit;
    const filter = options?.filter;

    const clauses: string[] = [];
    const params: unknown[] = [];

    if (threadId !== undefined) {
      params.push(threadId);
      clauses.push(`thread_id = $${params.length}`);
    }
    if (checkpointNs !== undefined) {
      params.push(checkpointNs);
      clauses.push(`checkpoint_ns = $${params.length}`);
    }
    if (beforeId !== undefined) {
      params.push(beforeId);
      clauses.push(`checkpoint_id < $${params.length}`);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    let limitClause = "";
    if (!filter && limit !== undefined) {
      params.push(Math.max(0, limit));
      limitClause = `LIMIT $${params.length}`;
    }

    const db = getDb();
    const result = await db.query<CheckpointRow>(
      `SELECT thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
              checkpoint_type, checkpoint_data, metadata_type, metadata_data, created_at
       FROM langgraph_checkpoints
       ${where}
       ORDER BY created_at DESC, checkpoint_id DESC
       ${limitClause}`,
      params
    );

    let yielded = 0;
    for (const row of result.rows) {
      if (limit !== undefined && yielded >= limit) {
        break;
      }
      const tuple = await this.buildTuple(row);
      if (filter && tuple.metadata) {
        const meta = tuple.metadata as Record<string, unknown>;
        const matches = Object.entries(filter).every(([key, val]) => meta[key] === val);
        if (!matches) {
          continue;
        }
      } else if (filter) {
        continue;
      }
      yielded += 1;
      yield tuple;
    }
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    _newVersions: ChannelVersions
  ): Promise<RunnableConfig> {
    const threadId = config.configurable?.thread_id as string | undefined;
    if (!threadId) {
      throw new Error("Missing configurable.thread_id for checkpoint put()");
    }
    const checkpointNs = (config.configurable?.checkpoint_ns as string | undefined) ?? "";
    const parentCheckpointId = (config.configurable?.checkpoint_id as string | undefined) ?? null;

    const [[checkpointType, checkpointData], [metadataType, metadataData]] = await Promise.all([
      this.serialize(checkpoint),
      this.serialize(metadata),
    ]);

    const db = getDb();
    await db.query(
      `INSERT INTO langgraph_checkpoints (
         thread_id, checkpoint_ns, checkpoint_id, parent_checkpoint_id,
         checkpoint_type, checkpoint_data, metadata_type, metadata_data
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (thread_id, checkpoint_ns, checkpoint_id) DO UPDATE SET
         parent_checkpoint_id = EXCLUDED.parent_checkpoint_id,
         checkpoint_type = EXCLUDED.checkpoint_type,
         checkpoint_data = EXCLUDED.checkpoint_data,
         metadata_type = EXCLUDED.metadata_type,
         metadata_data = EXCLUDED.metadata_data`,
      [
        threadId,
        checkpointNs,
        checkpoint.id,
        parentCheckpointId,
        checkpointType,
        checkpointData,
        metadataType,
        metadataData,
      ]
    );

    return {
      configurable: {
        thread_id: threadId,
        checkpoint_ns: checkpointNs,
        checkpoint_id: checkpoint.id,
      },
    };
  }

  async putWrites(
    config: RunnableConfig,
    writes: PendingWrite[],
    taskId: string
  ): Promise<void> {
    const threadId = config.configurable?.thread_id as string | undefined;
    const checkpointId = config.configurable?.checkpoint_id as string | undefined;
    if (!threadId || !checkpointId) {
      throw new Error("Missing configurable.thread_id or checkpoint_id for putWrites()");
    }
    const checkpointNs = (config.configurable?.checkpoint_ns as string | undefined) ?? "";

    const db = getDb();
    for (let i = 0; i < writes.length; i += 1) {
      const [channel, value] = writes[i];
      const idx = WRITES_IDX_MAP[channel] ?? i;
      const [valueType, valueData] = await this.serialize(value);

      await db.query(
        `INSERT INTO langgraph_checkpoint_writes (
           thread_id, checkpoint_ns, checkpoint_id, task_id, idx,
           channel, value_type, value_data
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (thread_id, checkpoint_ns, checkpoint_id, task_id, idx) DO UPDATE SET
           channel = EXCLUDED.channel,
           value_type = EXCLUDED.value_type,
           value_data = EXCLUDED.value_data`,
        [threadId, checkpointNs, checkpointId, taskId, idx, channel, valueType, valueData]
      );
    }
  }
}

export async function countThreadCheckpoints(threadId: string): Promise<number> {
  const db = getDb();
  const res = await db.query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM langgraph_checkpoints WHERE thread_id = $1",
    [threadId]
  );
  return Number(res.rows[0]?.count ?? "0");
}
