package com.printdeck.app;

import org.json.JSONArray;

import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Índice de capas de un G-code y extracción de los segmentos de extrusión de una capa.
 * Mantiene el fichero en memoria (máx. 40 MB) para que el doble recorrido sea rápido.
 */
public class GcodeIndex {
    private static class Layer {
        double z, x, y, e;
        int start, end;
        boolean absPos, absE;
    }

    private final byte[] data;
    private final List<Layer> layers = new ArrayList<Layer>();

    public GcodeIndex(File file) throws Exception {
        long len = file.length();
        if (len > 40L * 1024 * 1024) throw new Exception("G-code demasiado grande (max 40 MB)");
        data = new byte[(int) len];
        FileInputStream in = new FileInputStream(file);
        int off = 0, n;
        while ((n = in.read(data, off, data.length - off)) > 0) off += n;
        in.close();
    }

    public int size() { return layers.size(); }

    public double z(int i) {
        if (layers.isEmpty()) return 0;
        return layers.get(Math.max(0, Math.min(i, layers.size() - 1))).z;
    }

    public void parse() {
        layers.clear();
        double x = 0, y = 0, z = 0, e = 0, currentZ = -1;
        boolean absPos = true, absE = true;
        int pos = 0;
        while (pos < data.length) {
            int end = pos;
            while (end < data.length && data[end] != '\n') end++;
            String s = new String(data, pos, end - pos).trim();
            int next = Math.min(data.length, end + 1);
            if (s.startsWith("G90")) absPos = true;
            else if (s.startsWith("G91")) absPos = false;
            else if (s.startsWith("M82")) absE = true;
            else if (s.startsWith("M83")) absE = false;
            else if (s.startsWith("G0") || s.startsWith("G1") || s.startsWith("G2") || s.startsWith("G3")) {
                Double nx = param(s, 'X'), ny = param(s, 'Y'), nz = param(s, 'Z'), ne = param(s, 'E');
                if (nx != null) x = absPos ? nx : x + nx;
                if (ny != null) y = absPos ? ny : y + ny;
                if (nz != null) z = absPos ? nz : z + nz;
                if (ne != null) e = absE ? ne : e + ne;
                if (nz != null && z > currentZ + 0.001 && z > 0) {
                    if (currentZ >= 0) layers.get(layers.size() - 1).end = pos;
                    Layer L = new Layer();
                    L.z = z; L.start = next; L.x = x; L.y = y; L.e = e;
                    L.absPos = absPos; L.absE = absE;
                    layers.add(L);
                    currentZ = z;
                }
            }
            pos = next;
        }
        if (!layers.isEmpty()) layers.get(layers.size() - 1).end = data.length;
    }

    /** Devuelve [x1,y1,x2,y2, …] de movimientos con extrusión, limitado a max segmentos. */
    public JSONArray segments(int index, int max) throws Exception {
        JSONArray out = new JSONArray();
        if (index < 0 || index >= layers.size()) return out;
        Layer L = layers.get(index);
        double x = L.x, y = L.y, e = L.e;
        boolean absPos = L.absPos, absE = L.absE;
        int pos = L.start;
        while (pos < L.end && out.length() < max * 4) {
            int end = pos;
            while (end < L.end && data[end] != '\n') end++;
            String s = new String(data, pos, end - pos).trim();
            pos = Math.min(L.end, end + 1);
            if (s.startsWith("G90")) absPos = true;
            else if (s.startsWith("G91")) absPos = false;
            else if (s.startsWith("M82")) absE = true;
            else if (s.startsWith("M83")) absE = false;
            else if (s.startsWith("G0") || s.startsWith("G1") || s.startsWith("G2") || s.startsWith("G3")) {
                Double nx = param(s, 'X'), ny = param(s, 'Y'), ne = param(s, 'E');
                double ox = x, oy = y, oe = e;
                if (nx != null) x = absPos ? nx : x + nx;
                if (ny != null) y = absPos ? ny : y + ny;
                if (ne != null) e = absE ? ne : e + ne;
                boolean extrusion = ne != null && (absE ? e > oe + 0.0001 : ne > 0.0001);
                if (extrusion && (nx != null || ny != null)) {
                    out.put(ox); out.put(oy); out.put(x); out.put(y);
                }
            }
        }
        return out;
    }

    private static Double param(String s, char key) {
        int i = s.indexOf(key);
        while (i >= 0) {
            boolean start = i == 0 || s.charAt(i - 1) == ' ';
            if (start) {
                int j = i + 1;
                while (j < s.length()) {
                    char c = s.charAt(j);
                    if (Character.isDigit(c) || c == '.' || c == '-' || c == '+') j++;
                    else break;
                }
                try { return Double.parseDouble(s.substring(i + 1, j)); } catch (Exception e) { return null; }
            }
            i = s.indexOf(key, i + 1);
        }
        return null;
    }
}
