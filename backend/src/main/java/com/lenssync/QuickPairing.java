package com.lenssync;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Set;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Desktop-only helper. No administrative HTTP routes. The parent controls
 * lifetime and passes both the assigned origin and the key over a local pipe. */
@Component
@Profile("quick")
final class QuickPairing extends OncePerRequestFilter implements ApplicationRunner {
    private final ServletWebServerApplicationContext context;
    private volatile String phone;
    private byte[] key;

    QuickPairing(ServletWebServerApplicationContext context) {
        this.context = context;
    }

    @Override public void run(ApplicationArguments args) throws IOException {
        System.out.println("LENSSYNC_PORT=" + context.getWebServer().getPort());
        var input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.US_ASCII));
        configure(input.readLine(), input.readLine());
        System.out.println("LENSSYNC_READY");
        Thread.startVirtualThread(() -> {
            try { input.read(); } catch (IOException ignored) { }
            finally { context.close(); }
        });
    }

    void configure(String url, String secret) {
        if (phone != null || url == null || !url.matches("https://[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\\.trycloudflare\\.com")
                || secret == null || !secret.matches("[0-9A-F]{64}"))
            throw new IllegalArgumentException("Invalid quick pairing configuration");
        key = secret.getBytes(StandardCharsets.US_ASCII);
        phone = url;
    }

    boolean isPhone(String origin) { return phone != null && phone.equals(origin); }

    boolean canCreate(String candidate) {
        return phone != null && candidate.length() == 64 &&
            MessageDigest.isEqual(key, candidate.getBytes(StandardCharsets.US_ASCII));
    }

    private static final Set<String> ROUTES = Set.of("/", "/index.html", "/camera", "/camera/",
            "/manifest.webmanifest", "/pair.svg", "/api/health", "/ws");

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res,
                                              FilterChain chain) throws IOException, ServletException {
        String path = req.getRequestURI();
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; " +
                "object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; " +
                "img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' " +
                (phone == null ? "" : "wss" + phone.substring(5)));
        if (phone == null || !"GET".equals(req.getMethod()) || req.getQueryString() != null ||
                !(ROUTES.contains(path) || path.matches("/(assets|icons)/[a-zA-Z0-9_-]+\\.(js|css|woff2|svg|png|ico)"))) {
            res.setStatus(404);
            return;
        }
        chain.doFilter(req, res);
    }
}
