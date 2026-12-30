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
    Signaling server = new Signaling(json, java.util.Optional.empty(), Duration.ofSeconds(1), "");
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

    @Test void temporaryServerRequiresPrivateHostKeyAndOnlyOneRoom() throws Exception {
        QuickPairing quick = new QuickPairing(null);
        String key = "AB".repeat(32);
        String phone = "https://my-site.trycloudflare.com";
        assertThrows(IllegalArgumentException.class, () -> quick.configure(phone + ".example.com", key));
        assertThrows(IllegalArgumentException.class, () -> quick.configure(phone, ""));
        quick.configure(phone, key);
        assertTrue(quick.isPhone(phone));
        assertFalse(quick.isPhone("https://another.trycloudflare.com"));
        server = new Signaling(json, java.util.Optional.of(quick), Duration.ofMinutes(5), "");
        Device stranger = new Device("other");
        stranger.send("{\"type\":\"create\"}");
        assertEquals("error", stranger.type());
        String create = json.writeValueAsString(java.util.Map.of("type", "create", "key", key));
        Device host = new Device("private");
        host.send(create);
        assertEquals("session", host.type());
        assertFalse(host.inbox.getFirst().toString().contains(key));
        Device extra = new Device("extra");
        extra.send(create);
        assertEquals("busy", extra.inbox.getFirst().path("reason").asText());
        Device camera = new Device("phone");
        camera.join(host.inbox.getFirst().get("ticket").asText());
        assertEquals("ready", camera.type());
        assertEquals("ready", host.type());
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

    @Test void approvalRevokesQrAndRequiresMatchingRequest() throws Exception {
        Device studio = new Device("host"), phone = new Device("phone");
        String ticket = studio.create();
        String code = studio.inbox.getFirst().get("code").asText();
        assertTrue(code.matches("[0-9]{8}"));
        phone.send(json.writeValueAsString(java.util.Map.of("type", "manual", "code", code)));
        assertEquals("pending", phone.type());
        assertEquals(studio.inbox.getLast(), phone.inbox.getLast());
        assertFalse(phone.inbox.getLast().has("ticket"));
        studio.send("{\"type\":\"confirm\",\"allow\":true,\"match\":\"stale\"}");
        assertEquals("pending", phone.type());
        String digits = phone.inbox.getLast().get("match").asText();
        studio.send(json.writeValueAsString(java.util.Map.of("type","confirm","match",digits,"allow",true)));
        assertEquals("approved", phone.type());
        Device stale = new Device("old");
        stale.join(ticket);
        assertEquals("error", stale.type());
        Device join = new Device("join");
        join.join(phone.inbox.getLast().get("ticket").asText());
        assertEquals("ready", join.type());
    }

    @Test void manualLimitsSurviveReconnectAndDeclines() throws Exception {
        Device host = new Device("host");
        host.create();
        String request = json.writeValueAsString(java.util.Map.of("type", "manual",
                "code", host.inbox.getFirst().get("code").asText()));
        for (int i = 0; i < 6; i++) {
            Device client = new Device("phone-" + i);
            client.send(request);
            if (i < 3) {
                assertEquals("pending", client.type());
                host.send(json.writeValueAsString(java.util.Map.of("type","confirm","allow",false,
                        "match",client.inbox.getLast().get("match").asText())));
                assertEquals("declined", client.inbox.getLast().get("reason").asText());
            } else {
                assertEquals(i == 5 ? "limited" : "expired", client.inbox.getLast().get("reason").asText());
            }
        }
    }

    @Test void requiresOneTrustedOrigin() {
        assertEquals("https://example.com", WebConfig.validateOrigin("https://example.com/"));
        assertEquals("http://localhost:5173", WebConfig.validateOrigin("http://localhost:5173"));
        for (String bad : List.of("*", "", "http://site.org", "https://*.vercel.app", "https://site.com/path",
                "https://site.com#x", "https://user@site.com", "https://site.com,https://other.com"))
            assertThrows(IllegalArgumentException.class, () -> WebConfig.validateOrigin(bad));
    }
}
