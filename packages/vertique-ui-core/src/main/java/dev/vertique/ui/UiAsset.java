package dev.vertique.ui;

import java.nio.ByteBuffer;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * One immutable, checksum-verified file of an installed asset pack, with the headers a host should send.
 *
 * <p>The bytes never change for the life of the instance and no request data is ever mixed in.
 */
public final class UiAsset {

    private final String contentType;
    private final byte[] bytes;
    private final String sha256;
    private final Map<String, String> headers;

    UiAsset(String contentType, byte[] bytes, String sha256) {
        this.contentType = contentType;
        this.bytes = bytes;
        this.sha256 = sha256;
        Map<String, String> map = new LinkedHashMap<>();
        map.put("Content-Type", contentType);
        map.put("Content-Length", Integer.toString(bytes.length));
        map.put("Cache-Control", "public, max-age=31536000, immutable");
        map.put("ETag", "\"sha256-" + sha256 + "\"");
        map.put("X-Content-Type-Options", "nosniff");
        this.headers = Map.copyOf(map);
    }

    /** The exact Content-Type value to send. */
    public String contentType() {
        return contentType;
    }

    /** Lowercase hex SHA-256 of the content. */
    public String sha256() {
        return sha256;
    }

    public int length() {
        return bytes.length;
    }

    /** A read-only view of the content, positioned at zero. No copy is made. */
    public ByteBuffer content() {
        return ByteBuffer.wrap(bytes).asReadOnlyBuffer();
    }

    /** A copy of the content. */
    public byte[] bytes() {
        return bytes.clone();
    }

    /** Immutable response headers: content type, length, immutable caching, a strong ETag and nosniff. */
    public Map<String, String> headers() {
        return headers;
    }
}
