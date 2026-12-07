package io.github.abdullahberkeozder.finflow.ingestion;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.Executor;

@Configuration
public class IngestionAsyncConfig {

    @Bean(name = "bulkImportExecutor")
    public Executor bulkImportExecutor(
            @Value("${finflow.ingestion.worker-threads:4}") int workerThreads
    ) {
        int threads = Math.max(2, Math.min(16, workerThreads));
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(threads);
        executor.setMaxPoolSize(threads);
        executor.setQueueCapacity(64);
        executor.setThreadNamePrefix("finflow-import-");
        executor.initialize();
        return executor;
    }
}
