package com.printdeck.app;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Cliente HTTP mínimo para la API de OctoPrint. Sin dependencias externas. */
public class OctoClient {
    static final int CONNECT_TIMEOUT = 5000;
    static final int READ_TIMEOUT = 10000;

    private final String baseUrl;
    private final String apiKey;

    public OctoClient(String baseUrl, String apiKey) {
        this.baseUrl = normalize(baseUrl);
        this.apiKey = apiKey == null ? "" : apiKey.trim();
    }

    public static String normalize(String u) {
        if (u == null) return "";
        u = u.trim();
        if (u.length() == 0) return "";
        if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://" + u;
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    public String getBaseUrl() { return baseUrl; }

    public JSONObject get(String path) throws Exception {
        return request("GET", path, null);
    }

    public JSONObject post(String path, JSONObject body) throws Exception {
        return request("POST", path, body);
    }

    public JSONObject patch(String path, JSONObject body) throws Exception {
        return request("PATCH", path, body);
    }

    public JSONObject delete(String path) throws Exception {
        return request("DELETE", path, null);
    }

    /** Descarga un recurso binario (G-code) a un fichero. Devuelve el código HTTP. */
    public int download(String path, java.io.File outFile) throws Exception {
        java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(baseUrl + path).openConnection();
        c.setConnectTimeout(CONNECT_TIMEOUT);
        c.setReadTimeout(30000);
        if (apiKey.length() > 0) c.setRequestProperty("X-Api-Key", apiKey);
        int code = c.getResponseCode();
        if (code != 200) { c.disconnect(); return code; }
        java.io.InputStream is = c.getInputStream();
        java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile);
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) > 0) fos.write(buf, 0, n);
        fos.close();
        is.close();
        c.disconnect();
        return 200;
    }

    /** Sube un fichero por multipart/form-data. */
    public JSONObject upload(String path, String filename, java.io.InputStream in) throws Exception {
        String boundary = "----PrintDeck" + System.currentTimeMillis();
        HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + path).openConnection();
        c.setConnectTimeout(CONNECT_TIMEOUT);
        c.setReadTimeout(60000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        if (apiKey.length() > 0) c.setRequestProperty("X-Api-Key", apiKey);
        c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
        OutputStream os = c.getOutputStream();
        String safe = filename.replace("\"", "").replace("\r", "").replace("\n", "");
        os.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safe
                + "\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes("UTF-8"));
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        in.close();
        os.write(("\r\n--" + boundary + "--\r\n").getBytes("UTF-8"));
        os.close();
        int code = c.getResponseCode();
        InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
        String text = read(is);
        JSONObject out = new JSONObject();
        out.put("status", code);
        if (text != null && text.length() > 0) {
            try { out.put("body", new JSONObject(text)); }
            catch (JSONException e) { out.put("body", text); }
        }
        c.disconnect();
        return out;
    }

    public JSONObject request(String method, String path, JSONObject body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + path).openConnection();
        c.setConnectTimeout(CONNECT_TIMEOUT);
        c.setReadTimeout(READ_TIMEOUT);
        c.setRequestMethod(method);
        c.setRequestProperty("Accept", "application/json");
        if (apiKey.length() > 0) c.setRequestProperty("X-Api-Key", apiKey);
        if (body != null) {
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            byte[] data = body.toString().getBytes("UTF-8");
            OutputStream os = c.getOutputStream();
            os.write(data);
            os.close();
        }
        int code = c.getResponseCode();
        InputStream is = code >= 400 ? c.getErrorStream() : c.getInputStream();
        String text = read(is);
        JSONObject out = new JSONObject();
        out.put("status", code);
        if (text != null && text.length() > 0) {
            try {
                out.put("body", new JSONObject(text));
            } catch (JSONException e1) {
                try {
                    out.put("body", new org.json.JSONArray(text));
                } catch (JSONException e2) {
                    out.put("body", text);
                }
            }
        }
        c.disconnect();
        return out;
    }

    private static String read(InputStream is) throws Exception {
        if (is == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
        is.close();
        return new String(bos.toByteArray(), "UTF-8");
    }
}
