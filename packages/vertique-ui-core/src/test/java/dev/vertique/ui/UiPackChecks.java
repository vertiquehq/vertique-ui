package dev.vertique.ui;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Build-time checks for the prebuilt pack of the module that runs them, shared through the tests jar of
 * {@code vertique-ui-core}. They run against the module's own {@code target/classes}, so they prove what the jar will
 * contain.
 */
public final class UiPackChecks {

    private static final Pattern STATIC_IMPORT =
            Pattern.compile("\\b(?:import|export)\\b[^;\"'`()]*?\\bfrom\\s*([\"'])([A-Za-z0-9_./@:-]*)\\1");
    private static final Pattern DYNAMIC_IMPORT =
            Pattern.compile("\\bimport\\s*\\(\\s*([\"'])([A-Za-z0-9_./@:-]*)\\1\\s*\\)");
    private static final Pattern BARE_IMPORT = Pattern.compile("\\bimport\\s*([\"'])([A-Za-z0-9_./@:-]*)\\1");

    private static final String DESIGN = "ui-design";

    private UiPackChecks() {}

    /**
     * The pack {@code slug} is installed exactly once, as plain files without stray entries, validates together with
     * {@code ui-core} and every pack it requires, contains the {@code required} entry files, holds {@code transport.js}
     * only in {@code ui-core} and {@code theme.css} only in {@code ui-design}, and its modules import only relative
     * files of their own pack or of a pack in that composition.
     */
    public static void assertIntact(String slug, String... required) throws IOException {
        assertIntact(UiPackChecks.class.getClassLoader(), slug, required);
    }

    static void assertIntact(ClassLoader loader, String slug, String... required) throws IOException {
        List<URL> manifests = Collections.list(loader.getResources(UiAssets.ROOT + slug + "/manifest.properties"));
        assertEquals(1, manifests.size(), "pack '" + slug + "' must be installed exactly once: " + manifests);
        URL manifest = manifests.get(0);
        assertEquals("file", manifest.getProtocol(), "run the check against the module's own target/classes");

        UiAssets assets = UiAssets.of(loader, List.of(slug));
        UiAssets.Pack pack = assets.packs().stream()
                .filter(p -> p.slug().equals(slug))
                .findFirst()
                .orElseThrow();

        Set<String> expected = new HashSet<>(pack.files());
        expected.add("manifest.properties");
        assertEquals(
                expected,
                directoryEntries(manifest),
                "dist-java for '" + slug + "' must hold exactly the manifest files");
        for (String file : required) {
            assertTrue(pack.files().contains(file), "pack '" + slug + "' must contain " + file + ": " + pack.files());
        }
        assertOnlyIn(pack, "transport.js", UiAssets.CORE);
        assertOnlyIn(pack, "theme.css", DESIGN);

        UiAssets.Mount mount = assets.mount("/");
        for (String file : pack.files()) {
            if (file.endsWith(".js") || file.endsWith(".mjs")) {
                String source = new String(
                        mount.find(mount.url(slug, file)).orElseThrow().bytes(), StandardCharsets.UTF_8);
                for (String specifier : importSpecifiers(source)) {
                    assertResolves(assets, slug, file, specifier);
                }
            }
        }
    }

    /**
     * The manifest of pack {@code slug} lists exactly the {@code expected} direct dependencies, the ones its npm
     * package declares. {@link UiAssets} adds the transitive ones.
     */
    public static void assertRequires(String slug, String... expected) throws IOException {
        URL manifest = UiPackChecks.class.getClassLoader().getResource(UiAssets.ROOT + slug + "/manifest.properties");
        assertTrue(manifest != null, "pack '" + slug + "' is not installed");
        byte[] bytes;
        try (var in = manifest.openStream()) {
            bytes = in.readAllBytes();
        }
        assertEquals(
                Set.of(expected),
                Set.copyOf(PackManifest.parse(slug, bytes).requires()),
                "pack '" + slug + "' must require exactly its direct dependencies");
    }

    private static void assertOnlyIn(UiAssets.Pack pack, String file, String owner) {
        if (!pack.slug().equals(owner)) {
            assertTrue(!pack.files().contains(file), "only '" + owner + "' may contain " + file + ": " + pack.slug());
        }
    }

    private static Set<String> directoryEntries(URL manifest) throws IOException {
        Path directory;
        try {
            directory = Path.of(manifest.toURI()).getParent();
        } catch (URISyntaxException e) {
            throw new IOException(e);
        }
        try (Stream<Path> entries = Files.list(directory)) {
            Set<String> names = new HashSet<>();
            for (Path entry : (Iterable<Path>) entries::iterator) {
                assertTrue(Files.isRegularFile(entry), "nested entries are not allowed: " + entry);
                names.add(entry.getFileName().toString());
            }
            return names;
        } catch (UncheckedIOException e) {
            throw e.getCause();
        }
    }

    /** The string-literal module specifiers of static imports, re-exports, dynamic imports and side-effect imports. */
    static List<String> importSpecifiers(String source) {
        List<String> found = new ArrayList<>();
        for (Pattern pattern : List.of(STATIC_IMPORT, DYNAMIC_IMPORT, BARE_IMPORT)) {
            Matcher matcher = pattern.matcher(source);
            while (matcher.find()) {
                found.add(matcher.group(2));
            }
        }
        return found;
    }

    /**
     * Resolve {@code specifier} as a browser would from {@code <slug>/<file>} and require an allowlisted file of the
     * selected composition. Remote, absolute and bare specifiers cannot resolve this way.
     */
    static void assertResolves(UiAssets assets, String slug, String file, String specifier) {
        List<String> path = new ArrayList<>(List.of(slug));
        if (specifier.startsWith("./") || specifier.startsWith("../")) {
            for (String part : specifier.split("/", -1)) {
                if (part.equals("..")) {
                    if (path.isEmpty()) {
                        fail(slug + "/" + file + " imports '" + specifier + "' outside the composition");
                    }
                    path.remove(path.size() - 1);
                } else if (!part.equals(".")) {
                    path.add(part);
                }
            }
        } else {
            path.clear();
        }
        boolean ok = path.size() == 2
                && assets.packs().stream()
                        .anyMatch(p -> p.slug().equals(path.get(0)) && p.files().contains(path.get(1)));
        if (!ok) {
            fail(slug + "/" + file + " imports '" + specifier
                    + "', which is not a relative path to a file of its own pack or of a pack it requires");
        }
    }
}
