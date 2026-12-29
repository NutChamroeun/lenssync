package com.lenssync;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ResponseBody;
import java.util.Map;

@SpringBootApplication
@EnableScheduling
@Controller
public class LensSyncApplication {
    public static void main(String[] args) {
        SpringApplication.run(LensSyncApplication.class, args);
    }

    @GetMapping("/api/health")
    @ResponseBody
    Map<String, String> health() {
        return Map.of("status", "ok");
    }

    // Only browser routes use the SPA fallback. Missing assets and APIs keep their 404s.
    @GetMapping({"/studio", "/camera", "/camera/", "/library", "/library/"})
    String app() {
        return "forward:/index.html";
    }
}
