package dev.vertique.ui;

import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * The validated set of prebuilt UI asset packs a host chose to serve.
 *
 * <p>A pack is the directory {@code META-INF/vertique-ui/<slug>/} on the classpath, written by the frontend build. It
 * holds an allowlist, {@code manifest.properties}, naming every served file and its SHA-256, and the packs it
 * {@code requires}. {@link #of} reads the selected packs and everything they require once, rejects anything that is missing, corrupt, ambiguous or incompatible, and keeps the verified
 * bytes in memory. Nothing is read from the classpath later and no request value ever reaches a file system.
 *
 * <p>This type registers no route. A host asks {@link #mount(String)} for a {@link Mount}, serves the
 * {@link UiAsset} it finds, and owns authentication, the entry document and the Content-Security-Policy.
 */
public final class UiAssets {

    /** The slug of the pack every other pack imports from. It is always part of a selection. */
    public static final String CORE = "ui-core";

    static final String ROOT = "META-INF/vertique-ui/";

    private static final int MAX_FILES = 256;
    private static final int MAX_FILE_BYTES = 16 * 1024 * 1024;
    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(?:-[a-z0-9]+)*");
    private static final Pattern FILE = Pattern.compile("[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}");
    private static final Pattern PREFIX = Pattern.compile("/(?:[A-Za-z0-9._~-]+/)*");
    private static final Map<String, String> CONTENT_TYPES = Map.of(
            "js", "text/javascript; charset=utf-8",
            "mjs", "text/javascript; charset=utf-8",
            "css", "text/css; charset=utf-8",
            "json", "application/json; charset=utf-8",
            "svg", "image/svg+xml",
            "woff2", "font/woff2",
            "png", "image/png");

    /** A selected pack: its slug, the exact version string every selected pack shares, and its served file names. */
    public record Pack(String slug, String version, List<String> files) {}

    private record Loaded(Pack pack, PackManifest manifest, Map<String, UiAsset> assets) {}

    private final Map<String, Loaded> packs;
    private final String compositionHash;

    private UiAssets(Map<String, Loaded> packs, String compositionHash) {
        this.packs = packs;
        this.compositionHash = compositionHash;
    }

    /** Select packs from the class loader of this library. {@link #CORE} and every required pack are added. */
    public static UiAssets of(String... slugs) {
        ClassLoader loader = UiAssets.class.getClassLoader();
        return of(loader != null ? loader : ClassLoader.getSystemClassLoader(), List.of(slugs));
    }

    /**
     * Select packs from {@code loader}. {@link #CORE} is added when absent, and so is every pack a selected pack
     * lists in the {@code requires} key of its manifest, transitively.
     *
     * @throws UiAssetsException when a slug is malformed, a selected or required pack is not installed or is
     *     installed at more than one location, a manifest is corrupt, a listed file is missing or its checksum
     *     differs, {@link #CORE} requires another pack, or the packs do not form one exact version set built for the
     *     same core major
     */
    public static UiAssets of(ClassLoader loader, Collection<String> slugs) {
        Objects.requireNonNull(loader, "loader");
        TreeSet<String> selected = new TreeSet<>();
        selected.add(CORE);
        for (String slug : slugs) {
            if (slug == null || slug.length() > 64 || !SLUG.matcher(slug).matches()) {
                throw new UiAssetsException("Not a valid UI pack slug: " + slug);
            }
            selected.add(slug);
        }
        Map<String, Loaded> loaded = new TreeMap<>();
        Deque<String> pending = new ArrayDeque<>(selected);
        Map<String, String> requiredBy = new TreeMap<>();
        while (!pending.isEmpty()) {
            String slug = pending.poll();
            if (loaded.containsKey(slug)) {
                continue;
            }
            Loaded pack = load(loader, slug, requiredBy.get(slug));
            loaded.put(slug, pack);
            for (String required : pack.manifest().requires()) {
                if (!loaded.containsKey(required)) {
                    requiredBy.putIfAbsent(required, slug);
                    pending.add(required);
                }
            }
        }
        checkCompatible(loaded);
        return new UiAssets(Map.copyOf(loaded), hash(loaded));
    }

    /** 32 lowercase hex characters. It changes whenever a selected pack, version or file byte changes. */
    public String compositionHash() {
        return compositionHash;
    }

    /** The selected packs ordered by slug, {@link #CORE} included. */
    public List<Pack> packs() {
        return packs.values().stream()
                .map(Loaded::pack)
                .sorted((a, b) -> a.slug().compareTo(b.slug()))
                .toList();
    }

    /**
     * Fix the path prefix this composition is served under.
     *
     * @param prefix starts and ends with {@code /}; segments use only letters, digits and {@code . _ ~ -}; no
     *     {@code .} or {@code ..} segment; {@code /} alone is allowed
     * @throws UiAssetsException when the prefix is invalid
     */
    public Mount mount(String prefix) {
        if (prefix == null || prefix.length() > 200 || !PREFIX.matcher(prefix).matches()) {
            throw new UiAssetsException("Not a valid UI asset path prefix: " + prefix);
        }
        for (String segment : prefix.split("/")) {
            if (segment.equals(".") || segment.equals("..")) {
                throw new UiAssetsException("Not a valid UI asset path prefix: " + prefix);
            }
        }
        return new Mount(prefix);
    }

    /** The composition at one path prefix. */
    public final class Mount {

        private final String prefix;
        private final String base;

        private Mount(String prefix) {
            this.prefix = prefix;
            this.base = prefix + compositionHash + "/";
        }

        public String prefix() {
            return prefix;
        }

        /** {@code <prefix><hash>/}: the fingerprinted root every asset URL of this composition starts with. */
        public String base() {
            return base;
        }

        /**
         * The URL path of one allowlisted file.
         *
         * @throws UiAssetsException when the pack is not selected or does not list the file
         */
        public String url(String slug, String file) {
            Loaded pack = slug == null ? null : packs.get(slug);
            if (pack == null || file == null || !pack.assets().containsKey(file)) {
                throw new UiAssetsException("Not an allowlisted UI asset: " + slug + "/" + file);
            }
            return base + slug + "/" + file;
        }

        /**
         * Look up the asset for a request path, such as {@code /ops/<hash>/ui-forms/index.js}.
         *
         * <p>The path is the raw request path without query or fragment. It is compared as is, never decoded or
         * normalised, so anything that is not exactly an allowlisted asset of this composition is empty.
         */
        public Optional<UiAsset> find(String requestPath) {
            if (requestPath == null || !requestPath.startsWith(base)) {
                return Optional.empty();
            }
            String rest = requestPath.substring(base.length());
            int slash = rest.indexOf('/');
            if (slash <= 0 || rest.indexOf('/', slash + 1) >= 0) {
                return Optional.empty();
            }
            Loaded pack = packs.get(rest.substring(0, slash));
            return pack == null
                    ? Optional.empty()
                    : Optional.ofNullable(pack.assets().get(rest.substring(slash + 1)));
        }
    }

    private static Loaded load(ClassLoader loader, String slug, String requiredBy) {
        String directory = ROOT + slug + "/";
        URL manifestUrl = single(loader, slug, directory + PackManifest.FILE_NAME);
        if (manifestUrl == null) {
            throw new UiAssetsException("UI pack '" + slug + "' is not installed: add its artifact to the classpath"
                    + (requiredBy == null ? "" : " (required by '" + requiredBy + "')"));
        }
        PackManifest manifest = PackManifest.parse(slug, read(slug, manifestUrl, PackManifest.FILE_NAME));
        if (manifest.checksums().isEmpty() || manifest.checksums().size() > MAX_FILES) {
            throw new UiAssetsException("UI pack '" + slug + "' must list between 1 and " + MAX_FILES + " files");
        }
        Map<String, UiAsset> assets = new TreeMap<>();
        for (Map.Entry<String, String> entry : manifest.checksums().entrySet()) {
            String file = entry.getKey();
            String contentType = contentType(slug, file);
            URL url = single(loader, slug, directory + file);
            if (url == null) {
                throw new UiAssetsException("UI pack '" + slug + "' lists '" + file + "' but it is not installed");
            }
            if (!url.toExternalForm()
                    .equals(manifestUrl
                                    .toExternalForm()
                                    .substring(
                                            0, manifestUrl.toExternalForm().length() - PackManifest.FILE_NAME.length())
                            + file)) {
                throw new UiAssetsException("UI pack '" + slug + "' is split across locations at '" + file + "'");
            }
            byte[] bytes = read(slug, url, file);
            String actual = sha256(bytes);
            if (!actual.equals(entry.getValue())) {
                throw new UiAssetsException("UI pack '" + slug + "': checksum mismatch for '" + file + "'");
            }
            assets.put(file, new UiAsset(contentType, bytes, actual));
        }
        Pack pack = new Pack(slug, manifest.version(), List.copyOf(assets.keySet()));
        return new Loaded(pack, manifest, Map.copyOf(assets));
    }

    private static String contentType(String slug, String file) {
        int dot = file.lastIndexOf('.');
        String type = dot < 0 ? null : CONTENT_TYPES.get(file.substring(dot + 1).toLowerCase(Locale.ROOT));
        if (!FILE.matcher(file).matches() || file.equals(PackManifest.FILE_NAME) || type == null) {
            throw new UiAssetsException("UI pack '" + slug + "' lists a file that cannot be served: '" + file + "'");
        }
        return type;
    }

    private static URL single(ClassLoader loader, String slug, String name) {
        List<URL> found = new ArrayList<>();
        try {
            loader.getResources(name).asIterator().forEachRemaining(found::add);
        } catch (IOException e) {
            throw new UiAssetsException("UI pack '" + slug + "' could not be located: " + e.getMessage());
        }
        if (found.size() > 1) {
            throw new UiAssetsException("UI pack '" + slug + "' is installed more than once: " + found);
        }
        return found.isEmpty() ? null : found.get(0);
    }

    private static byte[] read(String slug, URL url, String file) {
        try {
            URLConnection connection = url.openConnection();
            connection.setUseCaches(false);
            try (InputStream in = connection.getInputStream()) {
                byte[] bytes = in.readNBytes(MAX_FILE_BYTES + 1);
                if (bytes.length > MAX_FILE_BYTES) {
                    throw new UiAssetsException("UI pack '" + slug + "': '" + file + "' is larger than 16 MiB");
                }
                return bytes;
            }
        } catch (IOException e) {
            throw new UiAssetsException("UI pack '" + slug + "': '" + file + "' cannot be read: " + e.getMessage());
        }
    }

    private static void checkCompatible(Map<String, Loaded> loaded) {
        PackManifest core = loaded.get(CORE).manifest();
        if (!core.requires().isEmpty()) {
            throw new UiAssetsException("UI pack '" + CORE + "' must not require other packs: " + core.requires());
        }
        for (Loaded pack : loaded.values()) {
            PackManifest manifest = pack.manifest();
            if (!manifest.version().equals(core.version())) {
                throw new UiAssetsException("UI packs must be one exact version set: '"
                        + pack.pack().slug() + "' is " + manifest.version() + " but " + CORE + " is " + core.version());
            }
            if (manifest.coreMajor() != core.major()) {
                throw new UiAssetsException("UI pack '" + pack.pack().slug() + "' was built for core major "
                        + manifest.coreMajor() + " but " + CORE + " is " + core.version());
            }
        }
    }

    private static String hash(Map<String, Loaded> loaded) {
        MessageDigest digest = digest();
        digest.update("vertique-ui-composition/1\n".getBytes(StandardCharsets.UTF_8));
        for (Loaded pack : loaded.values()) {
            digest.update((pack.pack().slug() + "\n" + pack.pack().version() + "\n").getBytes(StandardCharsets.UTF_8));
            for (String file : pack.pack().files()) {
                digest.update((file + "\t" + pack.assets().get(file).sha256() + "\n").getBytes(StandardCharsets.UTF_8));
            }
        }
        return HexFormat.of().formatHex(digest.digest(), 0, 16);
    }

    static String sha256(byte[] bytes) {
        return HexFormat.of().formatHex(digest().digest(bytes));
    }

    private static MessageDigest digest() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required", e);
        }
    }
}
