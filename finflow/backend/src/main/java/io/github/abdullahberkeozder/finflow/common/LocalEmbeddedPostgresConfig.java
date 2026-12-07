package io.github.abdullahberkeozder.finflow.common;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;

import javax.sql.DataSource;
import java.io.IOException;
import java.util.Map;

@Configuration
@Profile("local")
public class LocalEmbeddedPostgresConfig {

    @Bean(destroyMethod = "close")
    public EmbeddedPostgres embeddedPostgres() throws IOException {
        return EmbeddedPostgres.builder().start();
    }

    @Bean
    @Primary
    public DataSource localDataSource(EmbeddedPostgres pg) {
        return pg.getDatabase("postgres", "postgres", Map.of("reWriteBatchedInserts", "true"));
    }
}
