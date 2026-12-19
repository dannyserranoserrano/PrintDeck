package com.printdeck.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Vibrator;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Puente entre el dashboard local y el mundo nativo. Whitelist estricta. */
public class OctoBridge {
    private static final Set<String> POST_PATHS = new HashSet<String>(Arrays.asList(
            "/api/job", "/api/connection", "/api/printer/command",
            "/api/printer/tool", "/api/printer/bed", "/api/printer/printhead"));
    public static final int REQ_UPLOAD = 4711;

    private final Activity activity;
    private final WebView web;
    private final SharedPreferences prefs;
    private final ExecutorService exec = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private OctoClient client;
    private OctoSocket octoSocket;

    public OctoBridge(Activity a, WebView w) {
        this.activity = a;
        this.web = w;
        this.prefs = a.getSharedPreferences("printdeck", Context.MODE_PRIVATE);
        rebuildClient();
    }

    private void rebuildClient() {
        String server = prefs.getString("server", "");
        client = server.length() > 0 ? new OctoClient(server, prefs.getString("apiKey", "")) : null;
        if (octoSocket != null) { octoSocket.stop(); octoSocket = null; }
        if (client == null) return;
        octoSocket = new OctoSocket(client, new OctoSocket.Listener() {
            @Override public void onPush(JSONObject payload) {
                pushJs("window.onOctoPush(" + JSONObject.quote(payload.toString()) + ")");
            }
            @Override public void onLog(String line) {
                pushJs("window.onOctoLog(" + JSONObject.quote(line) + ")");
            }
            @Override public void onStatus(boolean connected, String detail) {
                pushJs("window.onOctoStatus(" + connected + "," + JSONObject.quote(detail) + ")");
            }
        });
        octoSocket.start();
    }

    private void pushJs(final String js) {
        main.post(new Runnable() {
            @Override public void run() {
                web.evaluateJavascript(js, null);
            }
        });
    }

    public void destroy() {
        if (octoSocket != null) { octoSocket.stop(); octoSocket = null; }
        exec.shutdown();
    }

    @JavascriptInterface
    public String request(final String op, String payloadStr) {
        final String id = UUID.randomUUID().toString();
        final JSONObject payload = new JSONObject();
        try {
            if (payloadStr != null && payloadStr.length() > 0) {
                JSONObject p = new JSONObject(payloadStr);
                java.util.Iterator<String> it = p.keys();
                while (it.hasNext()) { String k = it.next(); payload.put(k, p.get(k)); }
            }
        } catch (Exception ignored) { }
        exec.execute(new Runnable() {
            @Override public void run() {
                JSONObject result;
                try {
                    result = handle(op, payload);
                } catch (Throwable t) {
                    String msg = t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage();
                    result = err(msg, "exception");
                }
                final String json = result.toString();
                main.post(new Runnable() {
                    @Override public void run() {
                        web.evaluateJavascript("window.onNativeResult(" + JSONObject.quote(id) + ","
                                + JSONObject.quote(json) + ")", null);
                    }
                });
            }
        });
        return id;
    }

    private JSONObject handle(String op, JSONObject p) throws Exception {
        if ("config.get".equals(op)) return configGet();
        if ("config.save".equals(op)) return configSave(p);
        if ("test".equals(op)) return test(p);
        if ("state".equals(op)) return state();
        if ("post".equals(op)) return post(p);
        if ("gcode".equals(op)) return gcode(p);
        if ("files".equals(op)) return files();
        if ("pickAndUpload".equals(op)) return pickAndUpload();
        if ("remoteUpload".equals(op)) return remoteUpload(p);
        if ("fileCommand".equals(op)) return fileCommand(p);
        if ("fileDelete".equals(op)) return fileDelete(p);
        if ("profile".equals(op)) return simpleGet("/api/printerprofiles");
        if ("settings".equals(op)) return settings();
        if ("plug".equals(op)) return plug(p);
        if ("notify".equals(op)) return notifyUser(p);
        if ("enclosureOutputs".equals(op)) return enclosureOutputs();
        if ("enclosureSet".equals(op)) return enclosureSet(p);
        if ("systemCommands".equals(op)) return systemCommands();
        if ("systemCommand".equals(op)) return systemCommand(p);
        if ("gcodePrepare".equals(op)) return gcodePrepare();
        if ("gcodeLayer".equals(op)) return gcodeLayer(p);
        if ("ui".equals(op)) return ui(p);
        return err("Operacion desconocida: " + op, "unknown");
    }

    private OctoClient requireClient() throws Exception {
        if (client == null || client.getBaseUrl().length() == 0) throw new Exception("No hay servidor configurado");
        return client;
    }

    // ---------- config ----------

    private JSONObject configGet() throws Exception {
        JSONObject o = new JSONObject();
        o.put("ok", true);
        o.put("server", prefs.getString("server", ""));
        o.put("cameraUrl", prefs.getString("cameraUrl", ""));
        o.put("pollMs", prefs.getInt("pollMs", 3000));
        String defTabs = "[\"status\",\"control\",\"camera\",\"level\",\"files\",\"gcode\",\"gpio\",\"notices\",\"settings\",\"system\"]";
        String savedTabs = prefs.getString("tabs", null);
        if (savedTabs == null || (!savedTabs.contains("notices") && !savedTabs.contains("gcode"))) savedTabs = defTabs;
        o.put("tabs", new JSONArray(savedTabs));
        o.put("brightness", prefs.getFloat("brightness", 0.7f));
        o.put("keepAwake", prefs.getBoolean("keepAwake", true));
        o.put("batteryEnabled", prefs.getBoolean("batteryEnabled", false));
        o.put("stopAt", prefs.getInt("stopAt", 90));
        o.put("resumeAt", prefs.getInt("resumeAt", 20));
        o.put("plugOn", prefs.getString("plugOn", ""));
        o.put("plugOff", prefs.getString("plugOff", ""));
        o.put("hasApiKey", prefs.getString("apiKey", "").length() > 0);
        o.put("appVersion", "1.0");
        return o;
    }

    private JSONObject configSave(JSONObject p) throws Exception {
        SharedPreferences.Editor e = prefs.edit();
        if (p.has("server")) e.putString("server", OctoClient.normalize(p.optString("server")));
        String key = p.optString("apiKey", "");
        if (key.length() > 0) e.putString("apiKey", key.trim());
        if (p.has("cameraUrl")) e.putString("cameraUrl", p.optString("cameraUrl").trim());
        if (p.has("pollMs")) e.putInt("pollMs", Math.max(2000, p.optInt("pollMs", 3000)));
        if (p.has("tabs")) e.putString("tabs", p.optJSONArray("tabs") != null ? p.optJSONArray("tabs").toString() : "[]");
        if (p.has("brightness")) e.putFloat("brightness", (float) p.optDouble("brightness", 0.7));
        if (p.has("keepAwake")) e.putBoolean("keepAwake", p.optBoolean("keepAwake", true));
        if (p.has("batteryEnabled")) e.putBoolean("batteryEnabled", p.optBoolean("batteryEnabled", false));
        if (p.has("stopAt")) e.putInt("stopAt", Math.min(100, Math.max(40, p.optInt("stopAt", 90))));
        if (p.has("resumeAt")) e.putInt("resumeAt", Math.min(80, Math.max(5, p.optInt("resumeAt", 20))));
        if (p.has("plugOn")) e.putString("plugOn", p.optString("plugOn").trim());
        if (p.has("plugOff")) e.putString("plugOff", p.optString("plugOff").trim());
        e.apply();
        rebuildClient();
        return configGet();
    }

    // ---------- OctoPrint ----------

    private JSONObject test(JSONObject p) throws Exception {
        String server = p.has("server") ? p.optString("server") : prefs.getString("server", "");
        String key = p.optString("apiKey", "");
        if (key.length() == 0) key = prefs.getString("apiKey", "");
        if (server.length() == 0) return err("Falta la direccion del servidor", "config");
        OctoClient c = new OctoClient(server, key);
        JSONObject v = c.get("/api/version");
        int vs = v.optInt("status");
        if (vs == 401 || vs == 403) return err("Clave rechazada por OctoPrint", "auth");
        if (vs != 200) return err("HTTP " + vs, "http");
        JSONObject vb = v.optJSONObject("body");
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("version", vb != null ? vb.optString("server") : "");
        JSONObject pr = c.get("/api/printer?exclude=sd,history");
        out.put("printerStatus", pr.optInt("status"));
        if (pr.optInt("status") == 200 && pr.optJSONObject("body") != null) {
            JSONObject st = pr.optJSONObject("body").optJSONObject("state");
            out.put("printerState", st != null ? st.optString("text") : "");
            out.put("connected", true);
        } else if (pr.optInt("status") == 409) {
            out.put("printerState", "No conectada");
            out.put("connected", false);
        }
        return out;
    }

    private JSONObject state() throws Exception {
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("ts", System.currentTimeMillis());
        out.put("battery", battery());
        if (client == null) {
            out.put("configured", false);
            return out;
        }
        out.put("configured", true);
        JSONObject v = safeGet(client, "/api/version");
        JSONObject vb = v.optJSONObject("body");
        out.put("server", vb != null ? vb.optString("server") : "");
        out.put("serverStatus", v.optInt("status"));
        JSONObject j = safeGet(client, "/api/job");
        out.put("jobStatus", j.optInt("status"));
        JSONObject jb = j.optJSONObject("body");
        if (jb != null) out.put("job", jb);
        JSONObject pr = safeGet(client, "/api/printer?exclude=sd,history");
        out.put("printerStatus", pr.optInt("status"));
        JSONObject pb = pr.optJSONObject("body");
        if (pb != null) out.put("printer", pb);
        out.put("printerConnected", pr.optInt("status") == 200);
        return out;
    }

    private static JSONObject safeGet(OctoClient c, String path) {
        try { return c.get(path); }
        catch (Exception e) {
            try { JSONObject o = new JSONObject(); o.put("status", 0); o.put("error", e.getMessage()); return o; }
            catch (Exception ignored) { return new JSONObject(); }
        }
    }

    private JSONObject post(JSONObject p) throws Exception {
        String path = p.optString("path", "");
        if (!POST_PATHS.contains(path)) return err("Ruta no permitida", "policy");
        JSONObject body = p.optJSONObject("body");
        if (body == null) body = new JSONObject();
        if ("/api/job".equals(path)) {
            String cmd = body.optString("command", "");
            if (!Arrays.asList("start", "cancel", "restart", "pause").contains(cmd)) return err("Comando no permitido", "policy");
        }
        if ("/api/connection".equals(path)) {
            String cmd = body.optString("command", "");
            if (!"connect".equals(cmd) && !"disconnect".equals(cmd)) return err("Comando no permitido", "policy");
        }
        JSONObject r = requireClient().post(path, body);
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private JSONObject gcode(JSONObject p) throws Exception {
        JSONArray arr = p.optJSONArray("commands");
        if (arr == null || arr.length() == 0 || arr.length() > 20) return err("Lista de comandos invalida", "policy");
        JSONArray clean = new JSONArray();
        for (int i = 0; i < arr.length(); i++) {
            String c = arr.optString(i, "").trim();
            if (c.length() > 0 && c.length() <= 200) clean.put(c);
        }
        if (clean.length() == 0) return err("Sin comandos validos", "policy");
        JSONObject body = new JSONObject();
        body.put("commands", clean);
        JSONObject r = requireClient().post("/api/printer/command", body);
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private JSONObject files() throws Exception {
        JSONObject r = requireClient().get("/api/files?recursive=true");
        int st = r.optInt("status");
        if (st != 200) return err("HTTP " + st, st == 403 ? "auth" : "http");
        JSONObject b = r.optJSONObject("body");
        JSONArray list = b != null ? b.optJSONArray("files") : null;
        JSONArray outArr = new JSONArray();
        if (list != null) {
            for (int i = 0; i < list.length() && outArr.length() < 200; i++) {
                JSONObject f = list.optJSONObject(i);
                if (f == null) continue;
                JSONObject x = new JSONObject();
                x.put("name", f.optString("name"));
                x.put("path", f.optString("path"));
                x.put("origin", f.optString("origin"));
                x.put("size", f.optLong("size"));
                x.put("date", f.optLong("date"));
                x.put("type", f.optString("type"));
                x.put("display", f.optString("display"));
                outArr.put(x);
            }
        }
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("files", outArr);
        if (b != null) {
            out.put("free", b.optLong("free"));
            out.put("total", b.optLong("total"));
        }
        return out;
    }

    private JSONObject fileCommand(JSONObject p) throws Exception {
        String origin = p.optString("origin", "local");
        if (!"local".equals(origin) && !"sdcard".equals(origin)) return err("Origen no permitido", "policy");
        String path = p.optString("path", "");
        if (path.length() == 0) return err("Falta el fichero", "config");
        JSONObject body = new JSONObject();
        body.put("command", "select");
        if (p.optBoolean("print", false)) body.put("print", true);
        JSONObject r = requireClient().post("/api/files/" + origin + "/" + encodePath(path), body);
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private JSONObject fileDelete(JSONObject p) throws Exception {
        String origin = p.optString("origin", "local");
        if (!"local".equals(origin) && !"sdcard".equals(origin)) return err("Origen no permitido", "policy");
        String path = p.optString("path", "");
        if (path.length() == 0) return err("Falta el fichero", "config");
        JSONObject r = requireClient().delete("/api/files/" + origin + "/" + encodePath(path));
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private static String encodePath(String path) throws Exception {        String[] parts = path.split("/");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            if (i > 0) sb.append('/');
            sb.append(URLEncoder.encode(parts[i], "UTF-8").replace("+", "%20"));
        }
        return sb.toString();
    }

    private JSONObject simpleGet(String path) throws Exception {
        JSONObject r = requireClient().get(path);
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") == 200);
        return out;
    }

    private JSONObject settings() throws Exception {
        JSONObject r = requireClient().get("/api/settings");
        int st = r.optInt("status");
        if (st != 200) return err("HTTP " + st, st == 403 ? "auth" : "http");
        JSONObject b = r.optJSONObject("body");
        JSONObject out = new JSONObject();
        out.put("ok", true);
        if (b != null) {
            JSONObject plugins = b.optJSONObject("plugins");
            if (plugins != null) out.put("bedlevelingwizard", plugins.optJSONObject("bedlevelingwizard"));
            out.put("webcam", b.optJSONObject("webcam"));
        }
        return out;
    }

    private JSONObject plug(JSONObject p) throws Exception {
        String url = p.optString("url", "");
        String on = prefs.getString("plugOn", "");
        String off = prefs.getString("plugOff", "");
        if (url.length() == 0 || (!url.equals(on) && !url.equals(off))) return err("URL de enchufe no configurada", "policy");
        if (!url.startsWith("http://") && !url.startsWith("https://")) return err("URL invalida", "policy");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(5000);
        int code = c.getResponseCode();
        c.disconnect();
        JSONObject out = new JSONObject();
        out.put("ok", code >= 200 && code < 400);
        out.put("status", code);
        return out;
    }

    private JSONObject ui(JSONObject p) throws Exception {
        if (p.has("brightness")) {
            final float b = (float) Math.max(0.05, Math.min(1.0, p.optDouble("brightness", 0.7)));
            main.post(new Runnable() {
                @Override public void run() {
                    WindowManager.LayoutParams lp = activity.getWindow().getAttributes();
                    lp.screenBrightness = b;
                    activity.getWindow().setAttributes(lp);
                }
            });
        }
        if (p.has("keepAwake")) {
            final boolean on = p.optBoolean("keepAwake", true);
            main.post(new Runnable() {
                @Override public void run() {
                    if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
        if (p.has("vibrate")) {
            Vibrator v = (Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(Math.min(200, p.optInt("vibrate", 50)));
        }
        JSONObject out = new JSONObject();
        out.put("ok", true);
        return out;
    }

    private JSONObject battery() throws Exception {
        JSONObject o = new JSONObject();
        BatteryManager bm = (BatteryManager) activity.getSystemService(Context.BATTERY_SERVICE);
        o.put("level", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY));
        Intent i = activity.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (i != null) {
            int status = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
            o.put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
            o.put("plugged", i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0);
            o.put("tempC", i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0);
            o.put("health", healthName(i.getIntExtra(BatteryManager.EXTRA_HEALTH, 0)));
            o.put("voltageMv", i.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0));
        }
        o.put("guardEnabled", prefs.getBoolean("batteryEnabled", false));
        o.put("stopAt", prefs.getInt("stopAt", 90));
        o.put("resumeAt", prefs.getInt("resumeAt", 20));
        o.put("plugConfigured", prefs.getString("plugOn", "").length() > 0 && prefs.getString("plugOff", "").length() > 0);
        return o;
    }

    private static String healthName(int h) {
        switch (h) {
            case BatteryManager.BATTERY_HEALTH_GOOD: return "good";
            case BatteryManager.BATTERY_HEALTH_OVERHEAT: return "overheat";
            case BatteryManager.BATTERY_HEALTH_DEAD: return "dead";
            case BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE: return "over-voltage";
            case BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE: return "failure";
            case BatteryManager.BATTERY_HEALTH_COLD: return "cold";
            default: return "unknown";
        }
    }

    private JSONObject remoteUpload(JSONObject p) throws Exception {
        String url = p.optString("url", "").trim();
        if (!url.startsWith("http://") && !url.startsWith("https://")) return err("URL invalida", "policy");
        java.io.File cache = new java.io.File(activity.getCacheDir(), "remote.gcode");
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(60000);
        int code = c.getResponseCode();
        if (code != 200) { c.disconnect(); return err("HTTP " + code, "http"); }
        String name = p.optString("name", "").trim();
        if (name.length() == 0) {
            String path = c.getURL().getPath();
            name = path.substring(path.lastIndexOf('/') + 1);
            if (name.length() == 0) name = "remote.gcode";
        }
        String lower = name.toLowerCase();
        if (!(lower.endsWith(".gcode") || lower.endsWith(".gco") || lower.endsWith(".g"))) name = name + ".gcode";
        java.io.InputStream is = c.getInputStream();
        java.io.FileOutputStream fos = new java.io.FileOutputStream(cache);
        byte[] buf = new byte[8192];
        long total = 0;
        int n;
        while ((n = is.read(buf)) > 0) {
            total += n;
            if (total > 200L * 1024 * 1024) {
                fos.close(); is.close(); c.disconnect();
                return err("Fichero demasiado grande (max 200 MB)", "policy");
            }
            fos.write(buf, 0, n);
        }
        fos.close(); is.close(); c.disconnect();
        java.io.InputStream in = new java.io.FileInputStream(cache);
        JSONObject r = requireClient().upload("/api/files/local", name, in);
        boolean ok = r.optInt("status") >= 200 && r.optInt("status") < 300;
        JSONObject out = new JSONObject();
        out.put("ok", ok);
        out.put("name", name);
        out.put("bytes", total);
        if (!ok) out.put("error", "HTTP " + r.optInt("status"));
        return out;
    }

    private JSONObject pickAndUpload() throws Exception {
        main.post(new Runnable() {
            @Override public void run() {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                activity.startActivityForResult(i, REQ_UPLOAD);
            }
        });
        JSONObject o = new JSONObject();
        o.put("ok", true);
        return o;
    }

    public void onUploadResult(final Uri uri) {
        if (uri == null) { pushJs("window.onUploadResult(false,'Cancelado')"); return; }
        exec.execute(new Runnable() {
            @Override public void run() {
                try {
                    String name = queryName(uri);
                    String lower = name.toLowerCase();
                    if (!(lower.endsWith(".gcode") || lower.endsWith(".gco") || lower.endsWith(".g")))
                        throw new Exception("Solo se admiten ficheros G-code");
                    java.io.InputStream in = activity.getContentResolver().openInputStream(uri);
                    if (in == null) throw new Exception("No se pudo abrir el fichero");
                    JSONObject r = requireClient().upload("/api/files/local", name, in);
                    boolean ok = r.optInt("status") >= 200 && r.optInt("status") < 300;
                    pushJs("window.onUploadResult(" + ok + "," + JSONObject.quote(ok ? "Subido: " + name : "Error HTTP " + r.optInt("status")) + ")");
                } catch (Exception e) {
                    pushJs("window.onUploadResult(false," + JSONObject.quote(e.getMessage() == null ? "Error" : e.getMessage()) + ")");
                }
            }
        });
    }

    private String queryName(Uri uri) {
        String name = "upload.gcode";
        android.database.Cursor c = activity.getContentResolver().query(uri, null, null, null, null);
        if (c != null) {
            int idx = c.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
            if (c.moveToFirst() && idx >= 0) name = c.getString(idx);
            c.close();
        }
        return name;
    }

    private JSONObject notifyUser(JSONObject p) throws Exception {
        String title = p.optString("title", "PrintDeck");
        String text = p.optString("text", "");
        NotificationManager nm = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel("printdeck", "PrintDeck", NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(activity, "printdeck");
        } else {
            b = new Notification.Builder(activity);
        }
        b.setSmallIcon(android.R.drawable.stat_sys_warning).setContentTitle(title).setContentText(text).setAutoCancel(true);
        nm.notify((int) (System.currentTimeMillis() % 100000), b.build());
        JSONObject o = new JSONObject();
        o.put("ok", true);
        return o;
    }

    private static GcodeIndex gcodeIndex;

    private JSONObject enclosureOutputs() throws Exception {
        JSONObject r = requireClient().get("/plugin/enclosure/outputs");
        if (r.optInt("status") != 200) return err("HTTP " + r.optInt("status"), "http");
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("outputs", r.opt("body"));
        return out;
    }

    private JSONObject enclosureSet(JSONObject p) throws Exception {
        int id = p.optInt("indexId", -1);
        if (id < 0 || id > 99) return err("Salida invalida", "policy");
        JSONObject body = new JSONObject();
        body.put("status", p.optBoolean("status", false));
        JSONObject r = requireClient().patch("/plugin/enclosure/outputs/" + id, body);
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private JSONObject systemCommands() throws Exception {
        JSONObject r = requireClient().get("/api/system/commands");
        if (r.optInt("status") != 200) return err("HTTP " + r.optInt("status"), "http");
        JSONObject b = r.optJSONObject("body");
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("core", b != null ? b.optJSONArray("core") : new JSONArray());
        out.put("custom", b != null ? b.optJSONArray("custom") : new JSONArray());
        return out;
    }

    private JSONObject systemCommand(JSONObject p) throws Exception {
        String source = p.optString("source", "core");
        String action = p.optString("action", "");
        if (!source.matches("[a-z0-9_]+") || !action.matches("[a-z0-9_]+")) return err("Comando invalido", "policy");
        JSONObject r = requireClient().post("/api/system/commands/" + source + "/" + action, new JSONObject());
        JSONObject out = new JSONObject(r.toString());
        out.put("ok", r.optInt("status") >= 200 && r.optInt("status") < 300);
        return out;
    }

    private JSONObject gcodePrepare() throws Exception {
        JSONObject job = requireClient().get("/api/job");
        JSONObject jb = job.optJSONObject("body");
        JSONObject file = jb != null ? jb.optJSONObject("job") : null;
        file = file != null ? file.optJSONObject("file") : null;
        if (file == null || file.optString("path").length() == 0) return err("No hay trabajo activo", "job");
        String origin = file.optString("origin", "local");
        String path = file.optString("path");
        java.io.File cache = new java.io.File(activity.getCacheDir(), "viewer.gcode");
        int code = requireClient().download("/downloads/files/" + origin + "/" + encodePath(path), cache);
        if (code != 200 && !"local".equals(origin)) {
            JSONObject list = requireClient().get("/api/files/local?recursive=true");
            JSONObject lb = list.optJSONObject("body");
            JSONArray files = lb != null ? lb.optJSONArray("files") : null;
            String name = file.optString("name");
            String found = null;
            if (files != null) {
                for (int i = 0; i < files.length(); i++) {
                    JSONObject x = files.optJSONObject(i);
                    if (x != null && name.equals(x.optString("name")) && "machinecode".equals(x.optString("type"))) {
                        found = x.optString("path");
                        break;
                    }
                }
            }
            if (found != null) {
                origin = "local";
                path = found;
                code = requireClient().download("/downloads/files/local/" + encodePath(found), cache);
            }
        }
        if (code != 200) return err("No se pudo descargar el G-code " + origin + "/" + path + " (HTTP " + code + ")", "http");
        gcodeIndex = new GcodeIndex(cache);
        gcodeIndex.parse();
        JSONArray zs = new JSONArray();
        for (int i = 0; i < gcodeIndex.size(); i++) zs.put(gcodeIndex.z(i));
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("file", file.optString("display", file.optString("name")));
        out.put("layers", gcodeIndex.size());
        out.put("zs", zs);
        return out;
    }

    private JSONObject gcodeLayer(JSONObject p) throws Exception {
        if (gcodeIndex == null) return err("Analiza primero el G-code", "state");
        int i = p.optInt("index", 0);
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("index", i);
        out.put("z", gcodeIndex.z(i));
        out.put("segments", gcodeIndex.segments(i, 4000));
        return out;
    }

    private static JSONObject err(String msg, String kind) {
        JSONObject o = new JSONObject();
        try { o.put("ok", false); o.put("error", msg); o.put("kind", kind); } catch (Exception ignored) { }
        return o;
    }
}
