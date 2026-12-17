package com.printdeck.app;

import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Random;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Cliente SockJS de OctoPrint sobre WebSocket.
 * Solo lectura: estado en vivo, eventos y log serial (respuestas de la impresora).
 */
public class OctoSocket {
    public interface Listener {
        void onPush(JSONObject payload);
        void onLog(String line);
        void onStatus(boolean connected, String detail);
    }

    private final OctoClient client;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient http;
    private final Random random = new Random();
    private volatile boolean running;
    private WebSocket socket;
    private int retry;

    public OctoSocket(OctoClient client, Listener listener) {
        this.client = client;
        this.listener = listener;
        this.http = new OkHttpClient.Builder()
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .pingInterval(20, TimeUnit.SECONDS)
                .build();
    }

    public void start() {
        if (running) return;
        running = true;
        retry = 0;
        connect();
    }

    public void stop() {
        running = false;
        WebSocket s = socket;
        socket = null;
        if (s != null) s.close(1000, "stop");
    }

    private void connect() {
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("passive", true);
                    JSONObject r = client.post("/api/login", body);
                    JSONObject b = r.optJSONObject("body");
                    if (r.optInt("status") != 200 || b == null) throw new Exception("login pasivo HTTP " + r.optInt("status"));
                    final String auth = b.optString("name") + ":" + b.optString("session");
                    String wsUrl = client.getBaseUrl().replaceFirst("^http", "ws")
                            + "/sockjs/" + (100 + random.nextInt(800)) + "/" + sessionId() + "/websocket";
                    Request req = new Request.Builder().url(wsUrl).build();
                    http.newWebSocket(req, new WebSocketListener() {
                        @Override public void onOpen(WebSocket ws, Response response) {
                            socket = ws;
                            retry = 0;
                            listener.onStatus(true, "SockJS conectado");
                        }
                        @Override public void onMessage(WebSocket ws, String text) {
                            frame(ws, text, auth);
                        }
                        @Override public void onFailure(WebSocket ws, Throwable t, Response response) {
                            listener.onStatus(false, "SockJS: " + t.getMessage());
                            reconnect();
                        }
                        @Override public void onClosed(WebSocket ws, int code, String reason) {
                            listener.onStatus(false, "SockJS cerrado");
                            reconnect();
                        }
                    });
                } catch (Exception e) {
                    listener.onStatus(false, "SockJS: " + e.getMessage());
                    reconnect();
                }
            }
        }).start();
    }

    private void frame(WebSocket ws, String text, String auth) {
        try {
            if ("o".equals(text)) {
                send(ws, "{\"auth\":\"" + auth + "\"}");
                send(ws, "{\"throttle\":2}");
                return;
            }
            if ("h".equals(text)) return;
            if (text.startsWith("c")) { ws.close(1000, "server"); return; }
            if (!text.startsWith("a")) return;
            JSONArray arr = new JSONArray(text.substring(1));
            for (int i = 0; i < arr.length(); i++) {
                String msg = arr.optString(i, "");
                if (msg.length() == 0) continue;
                JSONObject o = new JSONObject(msg);
                if (o.has("current") || o.has("history")) {
                    JSONObject p = o.optJSONObject(o.has("current") ? "current" : "history");
                    if (p == null) continue;
                    listener.onPush(p);
                    JSONArray logs = p.optJSONArray("logs");
                    if (logs != null && logs.length() > 0) {
                        StringBuilder sb = new StringBuilder();
                        for (int j = 0; j < logs.length(); j++) sb.append(logs.optString(j)).append('\n');
                        listener.onLog(sb.toString());
                    }
                } else if (o.has("event")) {
                    listener.onPush(o);
                }
            }
        } catch (Exception ignored) { }
    }

    private void send(WebSocket ws, String msg) {
        JSONArray arr = new JSONArray();
        arr.put(msg);
        ws.send(arr.toString());
    }

    private void reconnect() {
        if (!running) return;
        int delay = Math.min(30, 2 << Math.min(retry, 4));
        retry++;
        main.postDelayed(new Runnable() {
            @Override public void run() { if (running) connect(); }
        }, delay * 1000L);
    }

    private String sessionId() {
        String chars = "abcdefghijklmnopqrstuvwxyz0123456789";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 8; i++) sb.append(chars.charAt(random.nextInt(chars.length())));
        return sb.toString();
    }
}
