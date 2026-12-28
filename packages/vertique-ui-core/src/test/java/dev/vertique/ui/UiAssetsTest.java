package dev.vertique.ui;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URLClassLoader;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class UiAssetsTest {

    @TempDir
    Path dir;

    private static final String SHA_A = "a".repeat(64);

    private UiAssets select(List<String> slugs, TestPack... packs) throws IOException {
        for (TestPack pack : packs) {
            pack.writeDirectory(dir);
        }
        try (URLClassLoader loader = TestPack.loader(dir)) {
            return UiAssets.of(loader, slugs);
        }
    }

    private TestPack forms() {
        return TestPack.of("ui-forms")
                .file("form.js", "import '../ui-core/index.js';export const form = 1;\n")
                .file("client.js", "export const client = 1;\n");
    }

    private UiAssetsException rejected(Consumer<TestPack> corruptCore, Consumer<TestPack> corruptForms)
            throws IOException {
        TestPack core = TestPack.core();
        TestPack forms = forms();
        corruptCore.accept(core);
        corruptForms.accept(forms);
        return assertThrows(UiAssetsException.class, () -> select(List.of("ui-forms"), core, forms));
    }

    @Test
    void servesVerifiedImmutableBytesFromTheComposition() throws IOException {
        UiAssets assets = select(List.of("ui-forms"), TestPack.core(), forms());
        UiAssets.Mount mount = assets.mount("/ops/");

        String url = mount.url("ui-forms", "form.js");
        assertEquals("/ops/" + assets.compositionHash() + "/ui-forms/form.js", url);
        assertTrue(assets.compositionHash().matches("[0-9a-f]{32}"));

        UiAsset asset = mount.find(url).orElseThrow();
        byte[] expected = "import '../ui-core/index.js';export const form = 1;\n".getBytes(StandardCharsets.UTF_8);
        assertArrayEquals(expected, asset.bytes());
        assertEquals(UiAssets.sha256(expected), asset.sha256());
        assertEquals(expected.length, asset.length());
        assertEquals("text/javascript; charset=utf-8", asset.contentType());
        assertEquals("text/javascript; charset=utf-8", asset.headers().get("Content-Type"));
        assertEquals("public, max-age=31536000, immutable", asset.headers().get("Cache-Control"));
        assertEquals("nosniff", asset.headers().get("X-Content-Type-Options"));
        assertEquals("\"sha256-" + asset.sha256() + "\"", asset.headers().get("ETag"));
        assertEquals(Integer.toString(expected.length), asset.headers().get("Content-Length"));
        assertThrows(UnsupportedOperationException.class, () -> asset.headers().put("X", "y"));
    }

    @Test
    void coreIsAlwaysSelectedAndPacksAreListedBySlug() throws IOException {
        UiAssets assets = select(List.of("ui-forms"), TestPack.core(), forms());

        assertEquals(
                List.of("ui-core", "ui-forms"),
                assets.packs().stream().map(UiAssets.Pack::slug).toList());
        assertEquals(List.of("client.js", "form.js"), assets.packs().get(1).files());
        assertEquals("0.1.0", assets.packs().get(0).version());
        assertTrue(assets.mount("/")
                .find(assets.mount("/").url("ui-core", "index.js"))
                .isPresent());
    }

    @Test
    void contentIsReadOnlyAndCopiesCannotChangeIt() throws IOException {
        UiAssets assets = select(List.of(), TestPack.core());
        UiAsset asset = assets.mount("/")
                .find(assets.mount("/").url("ui-core", "index.js"))
                .orElseThrow();

        ByteBuffer view = asset.content();
        assertTrue(view.isReadOnly());
        assertEquals(asset.length(), view.remaining());
        byte[] copy = asset.bytes();
        copy[0] = 0;
        assertEquals('e', asset.bytes()[0]);
        assertEquals('e', asset.content().get(0));
    }

    @Test
    void compositionHashIsStableAcrossOrderAndChangesWithAnyFileByte() throws IOException {
        TestPack core = TestPack.core();
        TestPack forms = forms();
        TestPack table = TestPack.of("ui-table").file("grid.js", "export const e = 1;\n");
        String first =
                select(List.of("ui-forms", "ui-table"), core, forms, table).compositionHash();
        String reordered = select(List.of("ui-table", "ui-forms", "ui-table", "ui-core"), core, forms, table)
                .compositionHash();
        String smaller = select(List.of("ui-forms"), core, forms).compositionHash();

        assertEquals(first, reordered);
        assertNotEquals(first, smaller);

        forms.file("client.js", "export const client = 2;\n");
        assertNotEquals(smaller, select(List.of("ui-forms"), core, forms).compositionHash());
    }

    @Test
    void servesFromAJarFile() throws IOException {
        TestPack core = TestPack.core();
        TestPack forms = forms().file("style.css", "a{color:red}").file("data.json", "{}");
        Path coreJar = core.writeJar(dir.resolve("core.jar"));
        Path formsJar = forms.writeJar(dir.resolve("forms.jar"));
        try (URLClassLoader loader = TestPack.loader(coreJar, formsJar)) {
            UiAssets assets = UiAssets.of(loader, List.of("ui-forms"));
            UiAssets.Mount mount = assets.mount("/a/b/");

            UiAsset form = mount.find(mount.url("ui-forms", "form.js")).orElseThrow();
            assertEquals(
                    "import '../ui-core/index.js';export const form = 1;\n",
                    new String(form.bytes(), StandardCharsets.UTF_8));
            assertEquals(
                    "text/css; charset=utf-8",
                    mount.find(mount.url("ui-forms", "style.css")).orElseThrow().contentType());
            assertEquals(
                    "application/json; charset=utf-8",
                    mount.find(mount.url("ui-forms", "data.json")).orElseThrow().contentType());
        }
    }

    @Test
    void jarAndDirectoryGiveTheSameComposition() throws IOException {
        TestPack core = TestPack.core();
        TestPack forms = forms();
        String fromDirectory = select(List.of("ui-forms"), core, forms).compositionHash();
        Path coreJar = core.writeJar(dir.resolve("c.jar"));
        Path formsJar = forms.writeJar(dir.resolve("w.jar"));
        try (URLClassLoader loader = TestPack.loader(coreJar, formsJar)) {
            assertEquals(fromDirectory, UiAssets.of(loader, List.of("ui-forms")).compositionHash());
        }
    }

    @Test
    void findIsAnExactAllowlistLookup() throws IOException {
        UiAssets assets = select(List.of("ui-forms"), TestPack.core(), forms());
        UiAssets.Mount mount = assets.mount("/ops/");
        String hash = assets.compositionHash();

        assertTrue(mount.find("/ops/" + hash + "/ui-core/index.js").isPresent());
        for (String path : new String[] {
            null,
            "",
            "/",
            "/ops/",
            "/ops",
            "/ops/" + hash,
            "/ops/" + hash + "/",
            "/ops/" + hash + "/ui-core",
            "/ops/" + hash + "/ui-core/",
            "/ops/" + "0".repeat(32) + "/ui-core/index.js",
            "/ops/" + hash.toUpperCase() + "/ui-core/index.js",
            "/other/" + hash + "/ui-core/index.js",
            "ops/" + hash + "/ui-core/index.js",
            "/ops/" + hash + "/ui-core/manifest.properties",
            "/ops/" + hash + "/ui-core/missing.js",
            "/ops/" + hash + "/ui-core/INDEX.JS",
            "/ops/" + hash + "/not-installed/index.js",
            "/ops/" + hash + "/ui-forms/index.js",
            "/ops/" + hash + "/ui-core/../ui-forms/form.js",
            "/ops/" + hash + "/../" + hash + "/ui-core/index.js",
            "/ops/" + hash + "/ui-core/./index.js",
            "/ops/" + hash + "/ui-core//index.js",
            "/ops/" + hash + "//ui-core/index.js",
            "/ops/" + hash + "/ui-core/index.js/",
            "/ops/" + hash + "/ui-core/index.js?v=1",
            "/ops/" + hash + "/ui-core/index.js#x",
            "/ops/" + hash + "/ui-core/%69ndex.js",
            "/ops/" + hash + "/ui%2dcore/index.js",
            "/ops/" + hash + "/ui-core/..%2fui-forms%2fform.js",
            "/ops/" + hash + "/ui-core/index.js%00.png",
            "/ops/" + hash + "/ui-core/index.js\u0000",
            "/ops/" + hash + "/ui-core\\index.js",
            "/ops/" + hash + "/ui-forms/form.js/extra"
        }) {
            assertEquals(Optional.empty(), mount.find(path), String.valueOf(path));
        }
    }

    @Test
    void anotherMountSharesTheHashButNotThePrefix() throws IOException {
        UiAssets assets = select(List.of(), TestPack.core());
        UiAssets.Mount root = assets.mount("/");
        UiAssets.Mount nested = assets.mount("/ops/v1.2/");

        assertEquals("/" + assets.compositionHash() + "/", root.base());
        assertEquals("/ops/v1.2/", nested.prefix());
        assertTrue(root.find(root.url("ui-core", "index.js")).isPresent());
        assertTrue(root.find(nested.url("ui-core", "index.js")).isEmpty());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "ops",
                "/ops",
                "ops/",
                "//",
                "/a//b/",
                "/./",
                "/../",
                "/a/../b/",
                "/a/./",
                "/a b/",
                "/a%2fb/",
                "/a?x=1/",
                "/a#/",
                "http://x/",
                "/a\\b/",
                "/é/",
                "/a\n/"
            })
    void rejectsAnInvalidPrefix(String prefix) throws IOException {
        UiAssets assets = select(List.of(), TestPack.core());
        assertThrows(UiAssetsException.class, () -> assets.mount(prefix));
    }

    @Test
    void rejectsANullPrefix() throws IOException {
        UiAssets assets = select(List.of(), TestPack.core());
        assertThrows(UiAssetsException.class, () -> assets.mount(null));
    }

    @Test
    void urlRefusesWhatIsNotAllowlisted() throws IOException {
        UiAssets.Mount mount = select(List.of(), TestPack.core()).mount("/");
        assertThrows(UiAssetsException.class, () -> mount.url("ui-core", "missing.js"));
        assertThrows(UiAssetsException.class, () -> mount.url("ui-core", "manifest.properties"));
        assertThrows(UiAssetsException.class, () -> mount.url("ui-forms", "form.js"));
        assertThrows(UiAssetsException.class, () -> mount.url(null, "index.js"));
        assertThrows(UiAssetsException.class, () -> mount.url("ui-core", null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "UI", "ui_core", "-ui", "ui-", "a--b", "../x", "a/b", "a b", "ä", "ui-core.js"})
    void rejectsAMalformedSlug(String slug) throws IOException {
        TestPack.core().writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of(slug)));
        }
    }

    @Test
    void rejectsANullSlug() throws IOException {
        TestPack.core().writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, Arrays.asList("ui-forms", null)));
        }
    }

    @Test
    void rejectsAPackThatIsNotInstalled() throws IOException {
        TestPack.core().writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            UiAssetsException e = assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of("ui-table")));
            assertTrue(e.getMessage().contains("ui-table"), e.getMessage());
        }
    }

    @Test
    void rejectsACompositionWithoutCore() throws IOException {
        forms().writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            UiAssetsException e = assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of("ui-forms")));
            assertTrue(e.getMessage().contains("ui-core"), e.getMessage());
        }
    }

    @Test
    void rejectsAPackInstalledTwice() throws IOException {
        TestPack core = TestPack.core();
        Path first = core.writeJar(dir.resolve("one.jar"));
        Path second = core.writeJar(dir.resolve("two.jar"));
        try (URLClassLoader loader = TestPack.loader(first, second)) {
            UiAssetsException e = assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of()));
            assertTrue(e.getMessage().contains("more than once"), e.getMessage());
        }
    }

    @Test
    void rejectsAPackSplitAcrossLocations() throws IOException {
        TestPack core = TestPack.core();
        TestPack missingFile = TestPack.core();
        missingFile.unwritten.add("index.js");
        Path manifestOnly = missingFile.writeJar(dir.resolve("manifest.jar"));
        Path fileOnly = dir.resolve("file.jar");
        // A jar that carries only the file, with no manifest of its own.
        try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(fileOnly))) {
            zip.putNextEntry(new ZipEntry(UiAssets.ROOT + "ui-core/index.js"));
            zip.write(core.files.get("index.js").getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        try (URLClassLoader loader = TestPack.loader(manifestOnly, fileOnly)) {
            UiAssetsException e = assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of()));
            assertTrue(e.getMessage().contains("split"), e.getMessage());
        }
    }

    @Test
    void rejectsAListedFileThatIsMissing() throws IOException {
        UiAssetsException e = rejected(core -> {}, forms -> forms.unwritten.add("client.js"));
        assertTrue(e.getMessage().contains("client.js"), e.getMessage());
    }

    @Test
    void rejectsAChecksumMismatch() throws IOException {
        UiAssetsException e = rejected(core -> {}, forms -> forms.checksumOverrides.put("form.js", SHA_A));
        assertTrue(e.getMessage().contains("checksum"), e.getMessage());
    }

    @Test
    void rejectsAFileChangedAfterTheManifestWasWritten() throws IOException {
        TestPack core = TestPack.core();
        core.writeDirectory(dir);
        Files.writeString(dir.resolve(UiAssets.ROOT + "ui-core/index.js"), "export const core = 2;\n");
        try (URLClassLoader loader = TestPack.loader(dir)) {
            assertThrows(UiAssetsException.class, () -> UiAssets.of(loader, List.of()));
        }
    }

    @Test
    void rejectsAVersionSetThatIsNotIdentical() throws IOException {
        UiAssetsException e = rejected(core -> {}, forms -> forms.version = "0.1.1");
        assertTrue(e.getMessage().contains("exact version set"), e.getMessage());
    }

    @Test
    void rejectsAPackBuiltForAnotherCoreMajor() throws IOException {
        UiAssetsException e = rejected(core -> {}, forms -> forms.coreMajor = 1);
        assertTrue(e.getMessage().contains("core major"), e.getMessage());
    }

    @Test
    void rejectsACoreWhoseCoreMajorIsNotItsOwnMajor() throws IOException {
        TestPack core = TestPack.core();
        core.version = "2.0.0";
        core.coreMajor = 1;
        assertThrows(UiAssetsException.class, () -> select(List.of(), core));
    }

    @Test
    void acceptsADifferentCoreMajorWhenAllPacksAgree() throws IOException {
        TestPack core = TestPack.core();
        core.version = "2.3.4";
        core.coreMajor = 2;
        TestPack forms = forms();
        forms.version = "2.3.4";
        forms.coreMajor = 2;
        assertEquals(2, select(List.of("ui-forms"), core, forms).packs().size());
    }

    @Test
    void rejectsAPackWhoseNameIsNotItsSlug() throws IOException {
        UiAssetsException e = rejected(core -> {}, forms -> forms.name = "ui-table");
        assertTrue(e.getMessage().contains("name"), e.getMessage());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "format=1\n",
                "format=2\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nsha256.index.js=AAAA\n",
                "name=ui-core\nversion=0.1.0\ncoreMajor=0\n",
                "format=1\nname=ui-core\ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\n",
                "format=1\nname=ui-core\nversion=latest\ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=zero\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n\n",
                "format=1\n\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n",
                "# comment\nformat=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nnot a pair\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nextra=1\n",
                "format=1\nformat=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nsha256.index.js=\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n=value\n",
                "format=1\nname=ui-core\nversion=0.1.0 \ncoreMajor=0\n",
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nsha256.index.js=NOTHEX\n"
            })
    void rejectsACorruptManifest(String manifest) throws IOException {
        TestPack core = TestPack.core();
        core.rawManifest = manifest;
        assertThrows(UiAssetsException.class, () -> select(List.of(), core));
    }

    @Test
    void rejectsAMalformedOrDuplicatedChecksum() throws IOException {
        String head = "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\n";
        for (String lines : new String[] {
            "sha256.index.js=" + "A".repeat(64) + "\n",
            "sha256.index.js=" + "a".repeat(63) + "\n",
            "sha256.index.js=" + "a".repeat(65) + "\n",
            "sha256.index.js=" + "a".repeat(64) + " \n",
            "sha256.index.js=" + "a".repeat(64) + "\nsha256.index.js=" + "b".repeat(64) + "\n"
        }) {
            TestPack core = TestPack.core();
            core.rawManifest = head + lines;
            assertThrows(UiAssetsException.class, () -> select(List.of(), core), lines);
        }
    }

    @Test
    void rejectsANonAsciiManifest() throws IOException {
        TestPack core = TestPack.core();
        core.rawManifest =
                "format=1\nname=ui-core\nversion=0.1.0\ncoreMajor=0\nsha256.index.js=" + SHA_A + "\nnote=\u00e9\n";
        assertThrows(UiAssetsException.class, () -> select(List.of(), core));
    }

    @Test
    void toleratesWindowsLineEndings() throws IOException {
        TestPack core = TestPack.core();
        core.rawManifest = core.manifest().replace("\n", "\r\n");
        assertEquals(1, select(List.of(), core).packs().size());
    }

    @Test
    void rejectsAnOversizedManifest() throws IOException {
        TestPack core = TestPack.core();
        core.rawManifest = "format=1\n".repeat(10_000);
        assertThrows(UiAssetsException.class, () -> select(List.of(), core));
    }

    @Test
    void rejectsAManifestWithoutFiles() throws IOException {
        TestPack core = TestPack.of(UiAssets.CORE);
        assertThrows(UiAssetsException.class, () -> select(List.of(), core));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "..",
                ".",
                ".hidden.js",
                "a b.js",
                "a/b.js",
                "a\\b.js",
                "a%2eb.js",
                "ä.js",
                "noextension",
                "trailingdot.",
                "index.js.map",
                "types.d.ts",
                "page.html",
                "run.exe",
                "x.JSX",
                "manifest.properties",
                "$.js"
            })
    void rejectsAFileThatMustNotBeServed(String file) throws IOException {
        TestPack core = TestPack.core();
        core.rawManifest = core.manifest() + "sha256." + file + "=" + SHA_A + "\n";
        UiAssetsException e = assertThrows(UiAssetsException.class, () -> select(List.of(), core));
        assertTrue(
                e.getMessage().contains("cannot be served") || e.getMessage().contains("not visible ASCII"),
                e.getMessage());
    }

    @Test
    void servesOnlyListedFilesEvenWhenOthersAreInstalled() throws IOException {
        TestPack core = TestPack.core();
        core.writeDirectory(dir);
        Files.writeString(dir.resolve(UiAssets.ROOT + "ui-core/index.js.map"), "{}");
        try (URLClassLoader loader = TestPack.loader(dir)) {
            UiAssets assets = UiAssets.of(loader, List.of());
            assertEquals(List.of("index.js"), assets.packs().get(0).files());
            assertTrue(assets.mount("/")
                    .find(assets.mount("/").base() + "ui-core/index.js.map")
                    .isEmpty());
        }
    }

    @Test
    void mapsEveryAllowedExtensionToItsContentType() throws IOException {
        TestPack core = TestPack.core()
                .file("a.mjs", "x")
                .file("b.css", "x")
                .file("c.json", "x")
                .file("d.svg", "x")
                .file("e.woff2", "x")
                .file("f.png", "x");
        UiAssets assets = select(List.of(), core);
        UiAssets.Mount mount = assets.mount("/");
        Map<String, String> expected = Map.of(
                "a.mjs", "text/javascript; charset=utf-8",
                "b.css", "text/css; charset=utf-8",
                "c.json", "application/json; charset=utf-8",
                "d.svg", "image/svg+xml",
                "e.woff2", "font/woff2",
                "f.png", "image/png");
        expected.forEach((file, type) -> assertEquals(
                type, mount.find(mount.url("ui-core", file)).orElseThrow().contentType(), file));
    }

    private TestPack table() {
        return TestPack.of("ui-table")
                .file("index.js", "import '../ui-forms/form.js';export const table = 1;\n")
                .requires("ui-core", "ui-forms");
    }

    private TestPack formsRequiringCore() {
        return forms().requires("ui-core");
    }

    @Test
    void selectingAPackAddsEveryPackItRequiresTransitively() throws IOException {
        UiAssets assets = select(List.of("ui-table"), TestPack.core(), formsRequiringCore(), table());

        assertEquals(
                List.of("ui-core", "ui-forms", "ui-table"),
                assets.packs().stream().map(UiAssets.Pack::slug).toList());
        UiAssets explicit = select(List.of("ui-table", "ui-forms"), TestPack.core(), formsRequiringCore(), table());
        assertEquals(explicit.compositionHash(), assets.compositionHash());
    }

    @Test
    void aRequiredPackThatIsNotInstalledFailsClosedAndNamesItsRequirer() throws IOException {
        UiAssetsException e =
                assertThrows(UiAssetsException.class, () -> select(List.of("ui-table"), TestPack.core(), table()));

        assertTrue(e.getMessage().contains("ui-forms"), e.getMessage());
        assertTrue(e.getMessage().contains("required by 'ui-table'"), e.getMessage());
    }

    @Test
    void aRequiredPackWithAnotherVersionFailsClosed() throws IOException {
        TestPack forms = formsRequiringCore();
        forms.version = "0.1.1";

        assertThrows(UiAssetsException.class, () -> select(List.of("ui-table"), TestPack.core(), forms, table()));
    }

    @Test
    void packsThatRequireEachOtherAreLoadedOnce() throws IOException {
        TestPack forms = forms().requires("ui-table");
        TestPack table = table();

        assertEquals(
                3,
                select(List.of("ui-forms"), TestPack.core(), forms, table)
                        .packs()
                        .size());
    }

    @Test
    void theCorePackMayNotRequireAnotherPack() throws IOException {
        TestPack core = TestPack.core().requires("ui-forms");

        UiAssetsException e =
                assertThrows(UiAssetsException.class, () -> select(List.of(), core, formsRequiringCore()));
        assertTrue(e.getMessage().contains("must not require"), e.getMessage());
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "requires=ui-forms,ui-forms",
                "requires=ui-forms,",
                "requires=,ui-forms",
                "requires=ui-forms, ui-core",
                "requires=UI-Forms",
                "requires=../ui-forms",
                "requires=ui-forms/x",
                "requires=ui-forms\nrequires=ui-core",
                "requires=",
                "requires=ui-table"
            })
    void rejectsAMalformedRequiresKey(String line) throws IOException {
        TestPack table = TestPack.of("ui-table").file("index.js", "export const table = 1;\n");
        table.extraLines.add(line);

        UiAssetsException e = assertThrows(
                UiAssetsException.class,
                () -> select(List.of("ui-table"), TestPack.core(), formsRequiringCore(), table));
        assertTrue(e.getMessage().contains("invalid manifest.properties"), e.getMessage());
    }
}
