package com.lenssync;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

class SignalingTest {
    final ObjectMapper json = new ObjectMapper();
    final Signaling server = new Signaling(json, Duration.ofSeconds(1), "");
    class Device {
        final WebSocketSession ws = mock(WebSocketSession.class);
        final List<JsonNode> inbox = new ArrayList<>();

        Device(String name) throws Exception {
            when(ws.getId()).thenReturn(name);
            when(ws.isOpen()).thenReturn(true);
            doAnswer(call -> {
                TextMessage message = call.getArgument(0);
                inbox.add(json.readTree(message.getPayload()));
                return null;
            }).when(ws).sendMessage(any());
            server.afterConnectionEstablished(ws);
        }

        void send(String payload) {
            server.handleTextMessage(ws, new TextMessage(payload));
        }
        void join(String ticket) { send("{\"type\":\"join\",\"ticket\":\"" + ticket + "\"}"); }
        String type() { return inbox.getLast().path("type").asText(); }
        String create() {
            send("{\"type\":\"create\"}");
            return inbox.getFirst().get("ticket").asText();
        }
    }

    @Test void ticketIsAtomicAndSeparateFromResume() throws Exception {
        Device studio = new Device("studio"), a = new Device("a"), b = new Device("b");
        String ticket = studio.create();
        assertEquals(43, ticket.length());
        assertNotEquals(ticket, studio.inbox.getFirst().get("token").asText());
        CompletableFuture.allOf(CompletableFuture.runAsync(() -> a.join(ticket)),
                                CompletableFuture.runAsync(() -> b.join(ticket))).join();
        assertEquals(List.of("error", "ready"), List.of(a.type(), b.type()).stream().sorted().toList());
        assertEquals("ready", studio.type());
        Device camera = a.type().equals("ready") ? a : b;
        camera.send("{\"type\":\"offer\",\"sdp\":\"test\"}");
        assertEquals("offer", studio.type());
        server.afterConnectionClosed(camera.ws, null);
        assertEquals("away", studio.type());
        Device resume = new Device("resume");
        resume.send("{\"type\":\"resume\",\"token\":\"" + camera.inbox.getFirst().get("token").asText() + "\"}");
        assertEquals("ready", resume.type());
        studio.send("{\"type\":\"leave\"}");
        assertEquals("ended", resume.type());
        Device replay = new Device("replay");
        replay.join(ticket);
        assertEquals("error", replay.type());
    }

    @Test void expiresEvenBetweenSweeps() throws Exception {
        Device studio = new Device("host"), camera = new Device("camera");
        String ticket = studio.create();
        Thread.sleep(1050);
        camera.join(ticket);
        assertEquals("error", camera.type());
        server.cleanup();
        assertEquals("expired", studio.type());
        verify(studio.ws).close();
    }

    @Test void manualNeedsHostAndConsumesQr() throws Exception {
        Device host = new Device("host"), phone = new Device("phone");
        String ticket = host.create();
        String code = host.inbox.getFirst().path("code").asText();
        phone.send(json.writeValueAsString(java.util.Map.of("type","manual","code",code)));
        assertEquals("confirm", phone.type());
        assertEquals(host.inbox.getLast().get("challenge"), phone.inbox.getLast().get("challenge"));
        host.send("{\"type\":\"approve\",\"id\":\"wrong\"}");
        assertEquals("confirm", phone.type());
        host.send(json.writeValueAsString(java.util.Map.of("type","approve","id",host.inbox.getLast().get("id"))));
        assertEquals("ready", phone.type());
        Device replay = new Device("replay");
        replay.join(ticket);
        assertEquals("error", replay.type());
    }

    @Test void manualThrottleSurvivesSocketChurnAndLeavesQrUsable() throws Exception {
        Device host = new Device("host");
        String ticket = host.create();
        for (int i = 0; i < 5; i++) {
            Device guess = new Device("guess" + i);
            guess.send("{\"type\":\"manual\",\"code\":\"00000000\"}");
            assertEquals("error", guess.type());
        }
        Device phone = new Device("phone");
        phone.send(json.writeValueAsString(java.util.Map.of("type", "manual",
                "code", host.inbox.getFirst().get("code"))));
        assertEquals("error", phone.type());
        assertEquals("session", host.type());
        Device qr = new Device("qr");
        qr.join(ticket);
        assertEquals("ready", qr.type());
    }

    @Test void requiresOneTrustedOrigin() {
        assertEquals("https://example.com", WebConfig.validateOrigin("https://example.com/"));
        assertEquals("http://localhost:5173", WebConfig.validateOrigin("http://localhost:5173"));
        for (String bad : List.of("*", "", "http://site.org", "https://*.vercel.app", "https://site.com/path",
                "https://site.com#x", "https://user@site.com", "https://site.com,https://other.com"))
            assertThrows(IllegalArgumentException.class, () -> WebConfig.validateOrigin(bad));
    }
}
