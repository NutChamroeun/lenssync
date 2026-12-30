package com.lenssync;

import java.net.URI;
import java.util.Map;
import java.util.Optional;
import java.util.List;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;

@Configuration
@EnableWebSocket
public class WebConfig implements WebSocketConfigurer, WebMvcConfigurer {
    private final Signaling signaling;
    private final String origin;

    private final Optional<QuickPairing> quick;

    WebConfig(Signaling signaling, Optional<QuickPairing> quick, @Value("${lenssync.frontend-url}") String url) {
        this.signaling = signaling;
        this.quick = quick;
        origin = validateOrigin(url);
    }

    static String validateOrigin(String url) {
        String origin = url.trim().replaceFirst("/$", "");
        URI uri = URI.create(origin);
        if (uri.getHost() == null || uri.getUserInfo() != null || !uri.getRawPath().isEmpty()
                || uri.getQuery() != null || uri.getFragment() != null || uri.getPort() > 65535
                || !("https".equals(uri.getScheme()) || ("http".equals(uri.getScheme())
                && Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost())))) {
            throw new IllegalArgumentException("Set LENSSYNC_FRONTEND_URL to one HTTPS origin or a local HTTP origin");
        }
        return origin;
    }

    @Override
    public void addCorsMappings(CorsRegistry cors) {
        cors.addMapping("/api/**").allowedOrigins(origin).allowedMethods("GET").allowCredentials(false);
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        var socket = registry.addHandler(signaling, "/ws");
        if (quick.isPresent()) {
            // The interceptor below additionally pins the exact assigned hostname.
            socket.setAllowedOriginPatterns(origin, "https://*.trycloudflare.com");
        } else socket.setAllowedOrigins(origin);
        socket.addInterceptors(new HandshakeInterceptor() {
                    @Override
                    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                                   WebSocketHandler handler, Map<String, Object> attributes) {
                        // Also reject a missing Origin and unexpected same-host requests.
                        List<String> values = request.getHeaders().get(HttpHeaders.ORIGIN);
                        boolean allowed = values != null && values.size() == 1
                                && request.getURI().getRawQuery() == null
                                && (origin.equals(values.getFirst()) ||
                                    quick.filter(q -> q.isPhone(values.getFirst())).isPresent());
                        if (!allowed) response.setStatusCode(HttpStatus.FORBIDDEN);
                        return allowed;
                    }
                    @Override
                    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                               WebSocketHandler handler, Exception failure) {}
                });
    }
}
