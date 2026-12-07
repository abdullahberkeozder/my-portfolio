-- V4: Collision-free transaction reference sequence & database-enforced ledger immutability

CREATE SEQUENCE IF NOT EXISTS tx_reference_seq START WITH 100000 INCREMENT BY 1;

CREATE OR REPLACE FUNCTION prevent_transaction_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Ledger immutability violation: transactions cannot be deleted (id=%)', OLD.id
        USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_transactions_no_delete ON transactions;
CREATE TRIGGER trg_transactions_no_delete
    BEFORE DELETE ON transactions
    FOR EACH ROW
    EXECUTE FUNCTION prevent_transaction_delete();

CREATE OR REPLACE FUNCTION prevent_finalized_transaction_mutation()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status IN ('SUCCEEDED', 'FAILED') THEN
        RAISE EXCEPTION 'Ledger immutability violation: finalized transaction (%) cannot be modified', OLD.id
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_transactions_no_update_final ON transactions;
CREATE TRIGGER trg_transactions_no_update_final
    BEFORE UPDATE ON transactions
    FOR EACH ROW
    EXECUTE FUNCTION prevent_finalized_transaction_mutation();
