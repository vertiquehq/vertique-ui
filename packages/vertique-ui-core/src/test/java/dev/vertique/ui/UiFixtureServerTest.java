package dev.vertique.ui;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.URI;
import java.net.URLClassLoader;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandlers;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class UiFixtureServerTest {

    @TempDir
    Path dir;

    private final HttpClient client = HttpClient.newHttpClient();
    private URLClassLoader loader;
    private UiFixtureServer server;
    private String hash;

    @BeforeEach
    void start() throws IOException {
        Path coreJar = TestPack.core().writeJar(dir.resolve("core.jar"));
        Path formsJar = TestPack.of("ui-forms")
                .file("form.js", "export const form = 1;\n")
                .file("style.css", "a{color:red}")
                .writeJar(dir.resolve("forms.jar"));
        loader = TestPack.loader(coreJar, formsJar);
        UiAssets assets = UiAssets.of(loader, List.of("ui-forms"));
        hash = assets.compositionHash();
        server = UiFixtureServer.start(assets, new UiFixtureServer.Options("/ops/", 0, null, null));
    }

    @AfterEach
    void stop() throws IOException {
        server.close();
        loader.close();
    }

    private HttpResponse<String> send(String method, String path, String... headers) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.port() + path));
        request.method(method, method.equals("POST") ? BodyPublishers.ofString("{}") : BodyPublishers.noBody());
        for (int i = 0; i < headers.length; i += 2) {
            request.header(headers[i], headers[i + 1]);
        }
        return client.send(request.build(), BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    @Test
    void listensOnLoopbackOnly() {
        assertEquals("http://127.0.0.1:" + server.port() + "/ops/", server.url().toString());
        assertTrue(server.port() > 0);
    }

    @Test
    void entryDocumentCarriesTheStrictPolicyAndNoInlineCode() throws Exception {
        HttpResponse<String> response = send("GET", "/ops/");

        assertEquals(200, response.statusCode());
        assertEquals("no-cache", response.headers().firstValue("Cache-Control").orElseThrow());
        String csp = response.headers().firstValue("Content-Security-Policy").orElseThrow();
        assertEquals(UiFixtureServer.DEFAULT_CSP, csp);
        assertFalse(csp.contains("unsafe"), csp);
        assertFalse(csp.contains("http"), csp);
        String body = response.body();
        assertTrue(body.contains("<script type=\"module\" src=\"/ops/bootstrap.js\"></script>"), body);
        assertTrue(body.contains("\"assets\":\"/ops/" + hash + "/\""), body);
        assertTrue(body.contains("\"slug\":\"ui-forms\""), body);
        assertFalse(body.contains("<style"), body);
        assertFalse(body.matches("(?s).*<script(?![^>]*(?:src=|type=\"application/json\")).*"), body);
        assertFalse(body.contains(" style="), body);
    }

    @Test
    void bootstrapIsAnExternalModuleAndCanBeReplaced() throws Exception {
        HttpResponse<String> response = send("GET", "/ops/bootstrap.js");
        assertEquals(200, response.statusCode());
        assertEquals(
                "text/javascript; charset=utf-8",
                response.headers().firstValue("Content-Type").orElseThrow());
        assertTrue(response.body().contains("window.vertiqueFixture"), response.body());

        UiAssets assets = UiAssets.of(loader, List.of("ui-forms"));
        try (UiFixtureServer custom = UiFixtureServer.start(
                assets,
                new UiFixtureServer.Options(
                        "/x/", 0, "export default 1;".getBytes(StandardCharsets.UTF_8), "default-src 'none'"))) {
            HttpResponse<String> replaced = client.send(
                    HttpRequest.newBuilder(URI.create(custom.url() + "bootstrap.js"))
                            .build(),
                    BodyHandlers.ofString());
            assertEquals("export default 1;", replaced.body());
            HttpResponse<String> page =
                    client.send(HttpRequest.newBuilder(custom.url()).build(), BodyHandlers.ofString());
            assertEquals(
                    "default-src 'none'",
                    page.headers().firstValue("Content-Security-Policy").orElseThrow());
        }
    }

    @Test
    void servesImmutableAssetsWithValidatorsAndAnswers304() throws Exception {
        String path = "/ops/" + hash + "/ui-forms/form.js";
        HttpResponse<String> response = send("GET", path);

        assertEquals(200, response.statusCode());
        assertEquals("export const form = 1;\n", response.body());
        assertEquals(
                "text/javascript; charset=utf-8",
                response.headers().firstValue("Content-Type").orElseThrow());
        assertEquals(
                "public, max-age=31536000, immutable",
                response.headers().firstValue("Cache-Control").orElseThrow());
        assertEquals(
                "nosniff",
                response.headers().firstValue("X-Content-Type-Options").orElseThrow());
        String etag = response.headers().firstValue("ETag").orElseThrow();

        HttpResponse<String> conditional = send("GET", path, "If-None-Match", etag);
        assertEquals(304, conditional.statusCode());
        assertEquals("", conditional.body());
        assertEquals(
                304, send("GET", path, "If-None-Match", "\"other\", " + etag).statusCode());
        assertEquals(200, send("GET", path, "If-None-Match", "\"other\"").statusCode());

        HttpResponse<String> head = send("HEAD", path);
        assertEquals(200, head.statusCode());
        assertEquals("", head.body());
        assertEquals("23", head.headers().firstValue("Content-Length").orElseThrow());
        assertEquals(
                "text/css; charset=utf-8",
                send("GET", "/ops/" + hash + "/ui-forms/style.css")
                        .headers()
                        .firstValue("Content-Type")
                        .orElseThrow());
    }

    @Test
    void refusesEverythingThatIsNotAnAllowlistedAsset() throws Exception {
        for (String path : List.of(
                "/ops/" + hash + "/ui-forms/manifest.properties",
                "/ops/" + hash + "/ui-forms/missing.js",
                "/ops/" + hash + "/ui-forms/../ui-core/index.js",
                "/ops/" + hash + "/ui-forms/%2e%2e/ui-core/index.js",
                "/ops/" + "0".repeat(32) + "/ui-forms/form.js",
                "/ops/" + hash + "/",
                "/ops/" + hash,
                "/elsewhere/",
                "/ops",
                "/")) {
            HttpResponse<String> response = send("GET", path);
            assertEquals(404, response.statusCode(), path);
            assertFalse(
                    response.headers().firstValue("Cache-Control").orElse("").contains("immutable"), path);
        }
    }

    @Test
    void acceptsOnlyReadMethodsOnTheContentRoutes() throws Exception {
        HttpResponse<String> response = send("POST", "/ops/" + hash + "/ui-forms/form.js");
        assertEquals(405, response.statusCode());
        assertEquals("GET, HEAD", response.headers().firstValue("Allow").orElseThrow());
        assertEquals(405, send("DELETE", "/ops/").statusCode());
        assertEquals(405, send("PUT", "/ops/bootstrap.js").statusCode());
        assertEquals(405, send("GET", "/_fixture/csp-report").statusCode());
    }

    @Test
    void theBlockedPageHasInlineCodeThePolicyMustRefuse() throws Exception {
        HttpResponse<String> response = send("GET", "/ops/blocked/");

        assertEquals(200, response.statusCode());
        assertEquals(
                UiFixtureServer.DEFAULT_CSP,
                response.headers().firstValue("Content-Security-Policy").orElseThrow());
        assertTrue(response.body().contains("<script>window.inlineScriptRan = true;</script>"), response.body());
        assertTrue(response.body().contains("<style>"), response.body());
    }

    @Test
    void recordsRequestsAndPolicyReportsUntilReset() throws Exception {
        send("GET", "/ops/");
        send("GET", "/ops/" + hash + "/ui-forms/missing.js");
        assertEquals(204, send("POST", "/_fixture/csp-report").statusCode());

        String requests = send("GET", "/_fixture/requests").body();
        assertTrue(requests.contains("{\"method\":\"GET\",\"path\":\"/ops/\",\"status\":200}"), requests);
        assertTrue(requests.contains("/ui-forms/missing.js\",\"status\":404}"), requests);
        assertEquals("[\"{}\"]", send("GET", "/_fixture/csp-reports").body());
        assertTrue(send("GET", "/_fixture/state").body().contains("\"hash\":\"" + hash + "\""));

        assertEquals(204, send("POST", "/_fixture/reset").statusCode());
        assertEquals("[]", send("GET", "/_fixture/csp-reports").body());
        assertFalse(send("GET", "/_fixture/requests").body().contains("missing.js"));
    }

    @Test
    void escapesJsonStrings() {
        assertEquals("\"a\\\"b\\\\c\\n\\u003cd\\u003e\"", UiFixtureServer.quote("a\"b\\c\n<d>"));
    }
}
