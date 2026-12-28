package dev.vertique.ui;

import java.io.IOException;
import java.io.OutputStream;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * A pack written under a temporary directory at test time, either as a classpath directory or as a jar. Nothing here
 * is a product asset: it exists only so the loader and the fixture server can be exercised.
 */
final class TestPack {

    final String slug;
    String version = "0.1.0";
    int coreMajor = 0;
    final Map<String, String> files = new LinkedHashMap<>();
    /** Lines added after the generated ones, e.g. an unknown key. */
    final List<String> extraLines = new ArrayList<>();
    /** Replaces the generated manifest entirely when set. */
    String rawManifest;
    /** Checksums to write instead of the real ones, by file name. */
    final Map<String, String> checksumOverrides = new LinkedHashMap<>();
    /** Files named in the manifest but not written. */
    final List<String> unwritten = new ArrayList<>();

    /** Slugs written to the {@code requires} key; the key is omitted when empty. */
    final List<String> requires = new ArrayList<>();

    String name;

    private TestPack(String slug) {
        this.slug = slug;
        this.name = slug;
    }

    static TestPack of(String slug) {
        return new TestPack(slug);
    }

    static TestPack core() {
        return of(UiAssets.CORE).file("index.js", "export const core = 1;\n");
    }

    TestPack requires(String... slugs) {
        requires.addAll(List.of(slugs));
        return this;
    }

    TestPack file(String name, String content) {
        files.put(name, content);
        return this;
    }

    String manifest() {
        if (rawManifest != null) {
            return rawManifest;
        }
        StringBuilder sb = new StringBuilder();
        sb.append("format=1\nname=")
                .append(name)
                .append("\nversion=")
                .append(version)
                .append('\n');
        sb.append("coreMajor=").append(coreMajor).append('\n');
        if (!requires.isEmpty()) {
            sb.append("requires=").append(String.join(",", requires)).append('\n');
        }
        for (Map.Entry<String, String> file : files.entrySet()) {
            String sha = checksumOverrides.getOrDefault(
                    file.getKey(), UiAssets.sha256(file.getValue().getBytes(StandardCharsets.UTF_8)));
            sb.append("sha256.").append(file.getKey()).append('=').append(sha).append('\n');
        }
        for (String line : extraLines) {
            sb.append(line).append('\n');
        }
        return sb.toString();
    }

    /** Write the pack beneath {@code root} as {@code META-INF/vertique-ui/<slug>/}. */
    Path writeDirectory(Path root) throws IOException {
        Path dir = root.resolve(UiAssets.ROOT + slug);
        Files.createDirectories(dir);
        Files.writeString(dir.resolve("manifest.properties"), manifest(), StandardCharsets.ISO_8859_1);
        for (Map.Entry<String, String> file : files.entrySet()) {
            if (!unwritten.contains(file.getKey())) {
                Files.writeString(dir.resolve(file.getKey()), file.getValue(), StandardCharsets.UTF_8);
            }
        }
        return root;
    }

    /** Write the pack into a jar file and return its path. */
    Path writeJar(Path jar) throws IOException {
        try (OutputStream out = Files.newOutputStream(jar);
                ZipOutputStream zip = new ZipOutputStream(out)) {
            entry(zip, UiAssets.ROOT + slug + "/manifest.properties", manifest().getBytes(StandardCharsets.ISO_8859_1));
            for (Map.Entry<String, String> file : files.entrySet()) {
                if (!unwritten.contains(file.getKey())) {
                    entry(
                            zip,
                            UiAssets.ROOT + slug + "/" + file.getKey(),
                            file.getValue().getBytes(StandardCharsets.UTF_8));
                }
            }
        }
        return jar;
    }

    private static void entry(ZipOutputStream zip, String name, byte[] bytes) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(bytes);
        zip.closeEntry();
    }

    /** A class loader that sees only the given directories and jars, never the real class path. */
    static URLClassLoader loader(Path... locations) throws IOException {
        URL[] urls = new URL[locations.length];
        for (int i = 0; i < locations.length; i++) {
            urls[i] = locations[i].toUri().toURL();
        }
        return new URLClassLoader(urls, null);
    }
}
