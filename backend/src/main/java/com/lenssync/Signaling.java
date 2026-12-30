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
    private final Map<String, Room> codes = new HashMap<>();
    private final Deque<Attempt> attempts = new ArrayDeque<>();
    private record Attempt(String address, long time) {}
    private final Set<Room> rooms = new HashSet<>();
    private static final int MAX_ROOMS = 64;
    private static final long REJOIN_MS = 150_000;

    private final Optional<QuickPairing> quick;

    Signaling(ObjectMapper json, Optional<QuickPairing> quick, @Value("${lenssync.session-expiration}") Duration lifetime,
              @Value("${lenssync.stun-url}") String stun) {
        this.json = json;
        this.quick = quick;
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
        Client pending;
        String match;
        int requests;
        long deadline;
        boolean approved;
        Room() {
            do {
                code = String.format(Locale.ROOT, "%08d", random.nextInt(100_000_000));
            } while (codes.containsKey(code));
            codes.put(code, this);
        }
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
        Seat seat;
        Room waiting;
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

    // Count failed lookups across connections too. Only use the transport peer,
    // never untrusted forwarded headers. A reverse proxy may share a quota.
    private void requestCode(Client c, String code, long now, List<Delivery> out) {
        var peer = c.socket.getRemoteAddress();
        String ip = peer == null ? "unknown" : peer.getHostString();
        attempts.removeIf(a -> now - a.time() >= 60_000);
        if (attempts.size() >= 40 || attempts.stream().filter(a -> ip.equals(a.address())).count() >= 5) {
            reject(c, "limited", out);
            return;
        }
        attempts.addLast(new Attempt(ip, now));
        Room room = codes.get(code);
        if (room == null || now >= room.expires || room.pending != null
                || room.requests >= 3 || room.studio.client == null) {
            reject(c, "expired", out);
            return;
        }
        c.waiting = room;
        room.pending = c;
        room.requests++;
        room.deadline = Math.min(room.expires, now + 30_000);
        room.match = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        var prompt = Map.of("type", "pending", "match", room.match);
        out.add(new Delivery(c, prompt));
        out.add(new Delivery(room.studio.client, prompt));
    }

    private void clearRequest(Room room, boolean approve, List<Delivery> out) {
        Client pending = room.pending;
        if (pending == null) return;
        room.pending = null;
        pending.waiting = null;
        clients.remove(pending.socket.getId());
        if (approve) {
            // Invalidate the displayed QR before handing a private ticket to
            // the requesting socket. Joining still requires a separate action.
            codes.remove(room.code);
            tickets.remove(room.ticket);
            room.approved = true;
            room.ticket = secret();
            tickets.put(room.ticket, room);
            out.add(new Delivery(pending, Map.of("type", "approved", "ticket", room.ticket), true));
        } else {
            reject(pending, "declined", out);
        }
        if (room.studio.client != null)
            out.add(new Delivery(room.studio.client, Map.of("type", approve ? "reserved" : "dismissed")));
    }

    private void dispatch(Client c, JsonNode data, long now, List<Delivery> out) {
        String type = data.path("type").asText();
        if (c.waiting != null) {
            clearRequest(c.waiting, false, out);
            return;
        }
        if (c.seat != null) {
            Seat seat = c.seat;
            if (type.equals("leave") || type.equals("ice-failed")) {
                end(seat.room, type.equals("leave") ? "ended" : "ice-failed", out);
                return;
            }
            boolean camera = seat == seat.room.camera;
            if (!camera && type.equals("confirm")) {
                Room room = seat.room;
                if (room.pending != null && room.match.equals(data.path("match").asText()))
                    clearRequest(room, now < room.deadline && data.path("allow").asBoolean(false), out);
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
                requestCode(c, data.path("code").asText(), now, out);
                return;
            }
            case "create" -> {
                if (quick.isPresent() && !quick.get().canCreate(data.path("key").asText())) {
                    reject(c, "invalid", out);
                    return;
                }
                if (rooms.size() >= (quick.isPresent() ? 1 : MAX_ROOMS)) {
                    reject(c, "busy", out);
                    return;
                }
                Room room = new Room();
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
                codes.remove(room.code);
                clearRequest(room, false, out);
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
            if (room.approved) {
                out.add(new Delivery(c, Map.of("type", "reserved", "token", seat.token, "stun", stun)));
                return;
            }
            out.add(new Delivery(c, Map.of("type", "session", "token", seat.token, "code", room.code,
                    "ticket", room.ticket, "ttl", room.expires - now, "stun", stun)));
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
        codes.remove(room.code, room);
        clearRequest(room, false, out);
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
            if (c == null) return;
            if (c.waiting != null) clearRequest(c.waiting, false, out);
            if (c.seat != null) {
                Seat seat = c.seat;
                seat.client = null;
                Room room = seat.room;
                if (seat == room.studio) clearRequest(room, false, out);
                room.expires = Math.min(room.expires, System.currentTimeMillis() + REJOIN_MS);
                if (seat.peer().client != null) out.add(new Delivery(seat.peer().client, Map.of("type", "away")));
            }
        }
        deliver(out);
    }

    @Scheduled(fixedDelay = 1000)
    void cleanup() {
        List<Delivery> out = new ArrayList<>();
        synchronized (this) {
            long now = System.currentTimeMillis();
            for (Room room : List.copyOf(rooms)) {
                if (room.pending != null && room.deadline <= now) clearRequest(room, false, out);
                if (room.expires <= now) end(room, "expired", out);
            }
            for (Client client : clients.values()) {
                if (client.seat == null && client.waiting == null && now - client.opened > 12_000) reject(client, "invalid", out);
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
