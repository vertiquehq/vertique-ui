package dev.vertique.ui;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URLClassLoader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class UiPackChecksTest {

    @TempDir
    Path dir;

    private void check(TestPack core, TestPack pack, String... required) throws IOException {
        core.writeDirectory(dir);
        pack.writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            UiPackChecks.assertIntact(loader, pack.slug, required);
        }
    }

    private TestPack form(String source) {
        return TestPack.of("ui-forms").file("form.js", source).file("client.js", "export const c = 1;\n");
    }

    @Test
    void acceptsAPackThatImportsItselfAndCore() {
        assertDoesNotThrow(() -> check(
                TestPack.core(),
                form(
                        "import{a as b}from\"../ui-core/index.js\";export*from'./client.js';const m=()=>import('./client.js');"),
                "form.js",
                "client.js"));
    }

    @Test
    void rejectsAMissingRequiredEntry() {
        AssertionError e = assertThrows(
                AssertionError.class, () -> check(TestPack.core(), form("export const a = 1;"), "field.js"));
        assertTrue(e.getMessage().contains("field.js"), e.getMessage());
    }

    @Test
    void rejectsAStrayFile() throws IOException {
        TestPack core = TestPack.core();
        core.writeDirectory(dir);
        TestPack pack = form("export const a = 1;");
        pack.writeDirectory(dir);
        Files.writeString(dir.resolve(UiAssets.ROOT + "ui-forms/form.js.map"), "{}");
        try (URLClassLoader loader = TestPack.loader(dir)) {
            assertThrows(AssertionError.class, () -> UiPackChecks.assertIntact(loader, "ui-forms"));
        }
    }

    @Test
    void rejectsANestedDirectory() throws IOException {
        TestPack core = TestPack.core();
        core.writeDirectory(dir);
        form("export const a = 1;").writeDirectory(dir);
        Files.createDirectory(dir.resolve(UiAssets.ROOT + "ui-forms/chunks"));
        try (URLClassLoader loader = TestPack.loader(dir)) {
            assertThrows(AssertionError.class, () -> UiPackChecks.assertIntact(loader, "ui-forms"));
        }
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "import 'https://cdn.example/x.js';",
                "import{a}from\"https://cdn.example/lit.js\";",
                "import{a}from\"//cdn.example/lit.js\";",
                "import {LitElement} from 'lit';",
                "import('lit')",
                "export * from \"lit\";",
                "import{a}from\"/abs/index.js\";",
                "import{a}from\"../../x.js\";",
                "import{a}from\"../ui-table/grid.js\";",
                "import{a}from\"../ui-core/missing.js\";",
                "import{a}from\"./missing.js\";",
                "import{a}from\"./client.js/../../ui-core/\";",
                "import{a}from\"../ui-core/chunks/x.js\";"
            })
    void rejectsAnImportThatDoesNotStayInsideTheComposition(String source) {
        assertThrows(AssertionError.class, () -> check(TestPack.core(), form(source)));
    }

    @Test
    void ignoresProseThatOnlyLooksLikeAnImport() {
        assertDoesNotThrow(() ->
                check(TestPack.core(), form("const a=\"cannot import from \"+b+\" file\";const c='export from '+d;")));
    }

    @Test
    void listsEverySpecifierStyle() {
        assertEquals(
                Set.of("./a.js", "./b.js", "./c.js", "./d.js", "./e.js"),
                Set.copyOf(
                        UiPackChecks.importSpecifiers(
                                "import a from'./a.js';import{b}from\"./b.js\";export*from'./c.js';import('./d.js');import './e.js'")));
        assertEquals(List.of(), UiPackChecks.importSpecifiers("const x = 1;"));
    }

    private void checkAll(TestPack pack, String... required) throws IOException {
        TestPack.core().writeDirectory(dir);
        TestPack.of("ui-forms")
                .file("index.js", "import '../ui-core/index.js';export const f = 1;\n")
                .requires("ui-core")
                .writeDirectory(dir);
        pack.writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            UiPackChecks.assertIntact(loader, pack.slug, required);
        }
    }

    @Test
    void acceptsAnImportOfARequiredPack() {
        TestPack table = TestPack.of("ui-table")
                .file("index.js", "import{f}from\"../ui-forms/index.js\";import '../ui-core/index.js';export{f};")
                .requires("ui-forms");
        assertDoesNotThrow(() -> checkAll(table, "index.js"));
    }

    @Test
    void rejectsAnImportOfAnInstalledPackThatIsNotRequired() {
        TestPack table = TestPack.of("ui-table").file("index.js", "import{f}from\"../ui-forms/index.js\";export{f};");
        AssertionError e = assertThrows(AssertionError.class, () -> checkAll(table, "index.js"));
        assertTrue(e.getMessage().contains("ui-forms/index.js"), e.getMessage());
    }

    @Test
    void rejectsATransportOutsideCore() {
        TestPack table = TestPack.of("ui-table")
                .file("index.js", "export const t = 1;\n")
                .file("transport.js", "export const x = 1;\n");
        AssertionError e = assertThrows(AssertionError.class, () -> checkAll(table, "index.js"));
        assertTrue(e.getMessage().contains("transport.js"), e.getMessage());
    }

    @Test
    void rejectsAThemeStylesheetOutsideTheDesignPack() throws IOException {
        TestPack.core().file("theme.css", "a{}").writeDirectory(dir);
        try (URLClassLoader loader = TestPack.loader(dir)) {
            AssertionError e = assertThrows(AssertionError.class, () -> UiPackChecks.assertIntact(loader, "ui-core"));
            assertTrue(e.getMessage().contains("theme.css"), e.getMessage());
        }
    }

    @Test
    void acceptsTheThemeStylesheetInTheDesignPack() {
        TestPack design = TestPack.of("ui-design")
                .file("index.js", "export const d = 1;\n")
                .file("theme.css", "a{}")
                .requires("ui-core");
        assertDoesNotThrow(() -> check(TestPack.core(), design, "index.js", "theme.css"));
    }
}
