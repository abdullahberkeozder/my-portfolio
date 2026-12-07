package io.github.abdullahberkeozder.finflow;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;

@SpringBootApplication
@EnableAsync
public class FinFlowApplication {
    public static void main(String[] args) {
        SpringApplication.run(FinFlowApplication.class, args);
    }
}
