package com.lenssync;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/** A room has exactly two fixed roles. Only the camera can initiate an offer.
 * State changes are atomic. All socket I/O runs outside the registry lock. */
@Component
public class Signaling extends TextWebSocketHandler {
    private final SecureRandom random = new SecureRandom();
    private final ObjectMapper json;
    private final String stun;
    private final long lifetime;
    private final Map<String, Client> clients = new HashMap<>();
    private final Map<String, Seat> resumes = new HashMap<>();
    private final Map<String, Room> tickets = new HashMap<>();
    private final Set<Room> rooms = new HashSet<>();
    private static final int MAX_ROOMS = 64;
    private static final long REJOIN_MS = 150_000;

    Signaling(ObjectMapper json, @Value("${lenssync.session-expiration}") Duration lifetime,
              @Value("${lenssync.stun-url}") String stun) {
        this.json = json;
        this.stun = stun;
        if (!stun.isBlank() && !stun.matches("stuns?:[^/\\s@]+"))
            throw new IllegalArgumentException("Invalid LENSSYNC_STUN_URL");
        this.lifetime = lifetime.toMillis();
        if (this.lifetime < 1000 || this.lifetime > 3_600_000)
            throw new IllegalArgumentException("Use a pairing lifetime from 1s to 1h, for example 5m");
    }

    private String secret() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private final class Room {
        final Seat studio = new Seat(this), camera = new Seat(this);
        String ticket = secret();
        String code;
        int requests;
        Client pending;
        String approval;
        long expires = System.currentTimeMillis() + lifetime;
    }

    private final class Seat {
        final String token = secret();
        final Room room;
        Client client;
        Seat(Room room) { this.room = room; }
        Seat peer() { return this == room.studio ? room.camera : room.studio; }
    }

    private static final class Client {
        final WebSocketSession socket;
        final long opened = System.currentTimeMillis();
        long window = opened;
        int messages;
        long deadline = opened + 12_000;
        Seat seat;
        Client(WebSocketSession session) {
            socket = new ConcurrentWebSocketSessionDecorator(session, 5000, 128 * 1024);
        }
    }

    private record Delivery(Client client, Object body, boolean close) {
        Delivery(Client client, Object body) { this(client, body, false); }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession socket) {
        socket.setTextMessageSizeLimit(64 * 1024);
        socket.setBinaryMessageSizeLimit(1024);
        synchronized (this) {
            clients.put(socket.getId(), new Client(socket));
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession socket, TextMessage message) {
        JsonNode data;
        try {
            data = json.readTree(message.getPayload());
        } catch (JsonProcessingException e) {
            data = null;
        }
        List<Delivery> out = new ArrayList<>();
        synchronized (this) {
            Client c = clients.get(socket.getId());
            if (c == null) return;
            long now = System.currentTimeMillis();
            if (now - c.window >= 10_000) {
                c.window = now;
                c.messages = 0;
            }
            if (++c.messages > 180 || data == null || !data.isObject()) {
                reject(c, "invalid", out);
            } else {
                dispatch(c, data, now, out);
            }
        }
        deliver(out);
    }

    // Bounded across socket churn, even behind a shared reverse proxy.
    private final Map<String,Integer> attempts = new HashMap<>();
    private long resetAt;
    private int total;
    private boolean allowed(Client c, long now) {
        if (now >= resetAt) {
            attempts.clear();
            total = 0;
            resetAt = now + 60_000;
        }
        var address = c.socket.getRemoteAddress();
        String key = address == null ? "unknown" : address.getHostString();
        return ++total <= 60 && attempts.merge(key, 1, Integer::sum) <= 5;
    }

    private void dispatch(Client c, JsonNode data, long now, List<Delivery> out) {
        String type = data.path("type").asText();
        if (c.seat != null) {
            Seat seat = c.seat;
            if (type.equals("leave") || type.equals("ice-failed")) {
                end(seat.room, type.equals("leave") ? "ended" : "ice-failed", out);
                return;
            }
            boolean camera = seat == seat.room.camera;
            if (!camera && type.equals("approve")) {
                Room room = seat.room;
                Client phone = room.pending;
                if (phone != null && data.path("id").asText().equals(room.approval)
                        && room.ticket != null && now < phone.deadline && now < room.expires
                        && clients.get(phone.socket.getId()) == phone && phone.seat == null) {
                    room.pending = null;
                    dispatch(phone, json.createObjectNode().put("type","join").put("ticket",room.ticket), now, out);
                }
                return;
            }
            boolean valid = switch (type) {
                case "offer" -> camera && data.path("sdp").isTextual();
                case "answer" -> !camera && data.path("sdp").isTextual();
                case "candidate" -> data.path("candidate").isObject();
                case "restart" -> !camera;
                default -> false;
            };
            if (!valid) reject(c, "invalid", out);
            else if (seat.peer().client != null) out.add(new Delivery(seat.peer().client, data));
            return;
        }

        Seat seat;
        switch (type) {
            case "manual" -> {
                String code = data.path("code").asText();
                Room room = allowed(c, now) && code.matches("[0-9]{8}") ?
                        rooms.stream().filter(r -> code.equals(r.code)).findFirst().orElse(null) : null;
                if (room == null || room.ticket == null || now >= room.expires ||
                        room.studio.client == null || ++room.requests > 3 ||
                        (room.pending != null && now < room.pending.deadline && room.pending.socket.isOpen())) {
                    reject(c, "expired", out);
                    return;
                }
                room.pending = c;
                room.approval = secret();
                c.deadline = Math.min(now + 30_000, room.expires);
                String challenge = Integer.toString(100000 + random.nextInt(900000));
                out.add(new Delivery(c, Map.of("type","confirm","challenge",challenge)));
                out.add(new Delivery(room.studio.client, Map.of("type","confirm","challenge",challenge,"id",room.approval)));
                return;
            }
            case "create" -> {
                if (rooms.size() >= MAX_ROOMS) {
                    reject(c, "busy", out);
                    return;
                }
                Room room = new Room();
                do {
                    room.code = Integer.toString(10000000 + random.nextInt(90000000));
                } while (rooms.stream().anyMatch(r -> room.code.equals(r.code)));
                rooms.add(room);
                tickets.put(room.ticket, room);
                seat = room.studio;
            }
            case "join" -> {
                Room room = tickets.get(data.path("ticket").asText());
                if (room == null || now >= room.expires) {
                    reject(c, "expired", out);
                    return;
                }
                if (room.studio.client == null) {
                    reject(c, "offline", out);
                    return;
                }
                // Consume only after validating the host, before announcing a peer.
                tickets.remove(room.ticket);
                room.ticket = null;
                seat = room.camera;
            }
            case "resume" -> {
                seat = resumes.get(data.path("token").asText());
                if (seat == null || now >= seat.room.expires) {
                    reject(c, "expired", out);
                    return;
                }
                if (seat.client != null) {
                    seat.client.seat = null;
                    reject(seat.client, "replaced", out);
                }
            }
            default -> {
                reject(c, "invalid", out);
                return;
            }
        }
        c.seat = seat;
        seat.client = c;
        resumes.put(seat.token, seat);
        Room room = seat.room;
        if (room.ticket != null) {
            out.add(new Delivery(c, Map.of("type", "session", "token", seat.token,
                    "code", room.code, "ticket", room.ticket, "ttl", room.expires - now, "stun", stun)));
        } else {
            out.add(new Delivery(c, Map.of("type", "bound", "token", seat.token, "stun", stun)));
            if (seat.peer().client != null) {
                room.expires = Long.MAX_VALUE;
                out.add(new Delivery(room.studio.client, Map.of("type", "ready")));
                out.add(new Delivery(room.camera.client, Map.of("type", "ready")));
            }
        }
    }

    private void reject(Client client, String reason, List<Delivery> out) {
        out.add(new Delivery(client, Map.of("type", "error", "reason", reason), true));
    }

    private void end(Room room, String reason, List<Delivery> out) {
        rooms.remove(room);
        if (room.ticket != null) tickets.remove(room.ticket);
        for (Seat seat : List.of(room.studio, room.camera)) {
            resumes.remove(seat.token);
            if (seat.client != null) {
                seat.client.seat = null;
                clients.remove(seat.client.socket.getId());
                out.add(new Delivery(seat.client, Map.of("type", reason), true));
                seat.client = null;
            }
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
        List<Delivery> out = new ArrayList<>();
        synchronized (this) {
            Client c = clients.remove(socket.getId());
            if (c == null || c.seat == null) return;
            Seat seat = c.seat;
            seat.client = null;
            Room room = seat.room;
            room.expires = Math.min(room.expires, System.currentTimeMillis() + REJOIN_MS);
            if (seat.peer().client != null) out.add(new Delivery(seat.peer().client, Map.of("type", "away")));
        }
        deliver(out);
    }

    @Scheduled(fixedDelay = 1000)
    void cleanup() {
        List<Delivery> out = new ArrayList<>();
        synchronized (this) {
            long now = System.currentTimeMillis();
            for (Room room : List.copyOf(rooms)) {
                if (room.expires <= now) end(room, "expired", out);
            }
            for (Client client : clients.values()) {
                if (client.seat == null && now >= client.deadline) reject(client, "invalid", out);
            }
        }
        deliver(out);
    }

    private void deliver(List<Delivery> out) {
        for (Delivery item : out) {
            WebSocketSession socket = item.client.socket;
            try {
                if (socket.isOpen()) socket.sendMessage(new TextMessage(json.writeValueAsString(item.body)));
                if (item.close) socket.close();
            } catch (IOException | RuntimeException failure) {
                try { socket.close(CloseStatus.SERVER_ERROR); } catch (IOException ignored) {}
            }
        }
    }
}
