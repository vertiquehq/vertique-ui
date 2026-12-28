package dev.vertique.ui;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * A loopback-only HTTP host for browser tests of composed UI asset packs under a restrictive Content-Security-Policy.
 * It serves the selected packs through {@link UiAssets.Mount}, an entry document and an external bootstrap module. It
 * serves no application data and no REST route: the test supplies the API.
 *
 * <p>Run it with the pack jars (or their {@code target/classes}) and this module's {@code target/test-classes} on
 * the class path:
 *
 * <pre>
 * java -cp ... dev.vertique.ui.UiFixtureServer [--packs a,b] [--prefix /ops/] [--port 0]
 *     [--bootstrap file.js] [--csp "policy"]
 * </pre>
 *
 * It prints {@code READY <url>} and runs until the process is stopped.
 */
public final class UiFixtureServer implements AutoCloseable {

    /** The default policy: same-origin scripts, styles and fetches only. No inline code of any kind. */
    public static final String DEFAULT_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; "
            + "connect-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; "
            + "frame-ancestors 'none'; report-uri /_fixture/csp-report";

    /**
     * Where packs are looked for when {@code --packs} is not given. Packs these require are added by
     * {@link UiAssets}; other products name theirs with {@code --packs}.
     */
    private static final List<String> KNOWN =
            List.of("ui-design", "ui-components", "ui-forms", "ui-table", "ui-console");

    private static final int MAX_LOG = 10_000;
    private static final int MAX_REPORT_BYTES = 64 * 1024;

    private static final String DEFAULT_BOOTSTRAP = """
            const config = JSON.parse(document.getElementById('vertique-ui-config').textContent);
            const violations = [];
            document.addEventListener('securitypolicyviolation', (event) => {
              violations.push({ directive: event.violatedDirective, blocked: event.blockedURI });
            });
            const loaded = [];
            const url = (slug, file) => config.assets + slug + '/' + file;
            const load = async (slug, file) => {
              const module = await import(url(slug, file));
              loaded.push(slug + '/' + file);
              return module;
            };
            window.vertiqueFixture = { config, violations, loaded, url, load };
            document.documentElement.dataset.fixture = 'ready';
            """;

    /** Fixture settings. {@code bootstrap} and {@code csp} are optional. */
    public record Options(String prefix, int port, byte[] bootstrap, String csp) {

        public static Options defaults() {
            return new Options("/ops/", 0, null, null);
        }
    }

    private final UiAssets assets;
    private final UiAssets.Mount mount;
    private final HttpServer server;
    private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();
    private final byte[] bootstrap;
    private final String csp;
    private final List<String> requests = new ArrayList<>();
    private final List<String> reports = new ArrayList<>();

    private UiFixtureServer(UiAssets assets, Options options) throws IOException {
        this.assets = assets;
        this.mount = assets.mount(options.prefix());
        this.bootstrap = options.bootstrap() != null
                ? options.bootstrap().clone()
                : DEFAULT_BOOTSTRAP.getBytes(StandardCharsets.UTF_8);
        this.csp = options.csp() != null ? options.csp() : DEFAULT_CSP;
        this.server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), options.port()), 0);
        this.server.createContext("/", this::handle);
        this.server.setExecutor(executor);
    }

    public static UiFixtureServer start(UiAssets assets, Options options) throws IOException {
        UiFixtureServer fixture = new UiFixtureServer(assets, options);
        fixture.server.start();
        return fixture;
    }

    public int port() {
        return server.getAddress().getPort();
    }

    /** The entry document URL, such as {@code http://127.0.0.1:8123/ops/}. */
    public URI url() {
        return URI.create("http://127.0.0.1:" + port() + mount.prefix());
    }

    public UiAssets.Mount mount() {
        return mount;
    }

    @Override
    public void close() {
        server.stop(0);
        executor.shutdownNow();
    }

    private void handle(HttpExchange exchange) throws IOException {
        int status = 500;
        String method = exchange.getRequestMethod();
        String path = exchange.getRequestURI().getRawPath();
        try {
            status = route(exchange, method, path);
        } finally {
            exchange.close();
            synchronized (requests) {
                if (requests.size() < MAX_LOG) {
                    requests.add("{\"method\":" + quote(method) + ",\"path\":" + quote(path) + ",\"status\":" + status
                            + "}");
                }
            }
        }
    }

    private int route(HttpExchange exchange, String method, String path) throws IOException {
        boolean read = method.equals("GET") || method.equals("HEAD");
        String prefix = mount.prefix();
        if (path.equals("/_fixture/csp-report")) {
            if (!method.equals("POST")) {
                return reject(exchange, "POST");
            }
            String body = new String(exchange.getRequestBody().readNBytes(MAX_REPORT_BYTES), StandardCharsets.UTF_8);
            synchronized (reports) {
                if (reports.size() < MAX_LOG) {
                    reports.add(body);
                }
            }
            return send(exchange, 204, "text/plain", new byte[0], false, null);
        }
        if (path.equals("/_fixture/reset")) {
            if (!method.equals("POST")) {
                return reject(exchange, "POST");
            }
            synchronized (requests) {
                requests.clear();
            }
            synchronized (reports) {
                reports.clear();
            }
            return send(exchange, 204, "text/plain", new byte[0], false, null);
        }
        if (!read) {
            return reject(exchange, "GET, HEAD");
        }
        boolean head = method.equals("HEAD");
        if (path.equals("/_fixture/state")) {
            return json(exchange, head, stateJson());
        }
        if (path.equals("/_fixture/requests")) {
            synchronized (requests) {
                return json(exchange, head, "[" + String.join(",", requests) + "]");
            }
        }
        if (path.equals("/_fixture/csp-reports")) {
            synchronized (reports) {
                return json(
                        exchange,
                        head,
                        "["
                                + String.join(
                                        ",",
                                        reports.stream()
                                                .map(UiFixtureServer::quote)
                                                .toList()) + "]");
            }
        }
        if (path.equals(prefix)) {
            return send(
                    exchange,
                    200,
                    "text/html; charset=utf-8",
                    entryDocument().getBytes(StandardCharsets.UTF_8),
                    head,
                    csp);
        }
        if (path.equals(prefix + "bootstrap.js")) {
            return send(exchange, 200, "text/javascript; charset=utf-8", bootstrap, head, null);
        }
        if (path.equals(prefix + "blocked/")) {
            return send(
                    exchange,
                    200,
                    "text/html; charset=utf-8",
                    blockedDocument().getBytes(StandardCharsets.UTF_8),
                    head,
                    csp);
        }
        Optional<UiAsset> asset = mount.find(path);
        if (asset.isEmpty()) {
            return send(
                    exchange,
                    404,
                    "text/plain; charset=utf-8",
                    "Not found".getBytes(StandardCharsets.UTF_8),
                    head,
                    null);
        }
        return serve(exchange, asset.get(), head);
    }

    private static int serve(HttpExchange exchange, UiAsset asset, boolean head) throws IOException {
        Headers out = exchange.getResponseHeaders();
        asset.headers().forEach((name, value) -> {
            if (!name.equals("Content-Length")) {
                out.set(name, value);
            }
        });
        String match = exchange.getRequestHeaders().getFirst("If-None-Match");
        if (match != null
                && Arrays.stream(match.split(","))
                        .map(String::trim)
                        .anyMatch(v -> v.equals("*") || v.equals(asset.headers().get("ETag")))) {
            exchange.sendResponseHeaders(304, -1);
            return 304;
        }
        if (head) {
            out.set("Content-Length", Integer.toString(asset.length()));
            exchange.sendResponseHeaders(200, -1);
        } else {
            exchange.sendResponseHeaders(200, asset.length());
            try (OutputStream body = exchange.getResponseBody()) {
                body.write(asset.bytes());
            }
        }
        return 200;
    }

    private static int reject(HttpExchange exchange, String allow) throws IOException {
        exchange.getResponseHeaders().set("Allow", allow);
        exchange.sendResponseHeaders(405, -1);
        return 405;
    }

    private static int json(HttpExchange exchange, boolean head, String body) throws IOException {
        return send(exchange, 200, "application/json", body.getBytes(StandardCharsets.UTF_8), head, null);
    }

    private static int send(HttpExchange exchange, int status, String type, byte[] body, boolean head, String policy)
            throws IOException {
        Headers out = exchange.getResponseHeaders();
        out.set("Content-Type", type);
        out.set("Cache-Control", "no-cache");
        out.set("X-Content-Type-Options", "nosniff");
        out.set("Referrer-Policy", "no-referrer");
        if (policy != null) {
            out.set("Content-Security-Policy", policy);
        }
        if (status == 204 || head) {
            if (head) {
                out.set("Content-Length", Integer.toString(body.length));
            }
            exchange.sendResponseHeaders(status, -1);
            return status;
        }
        exchange.sendResponseHeaders(status, body.length);
        try (OutputStream out2 = exchange.getResponseBody()) {
            out2.write(body);
        }
        return status;
    }

    private String stateJson() {
        StringBuilder packs = new StringBuilder();
        for (UiAssets.Pack pack : assets.packs()) {
            if (packs.length() > 0) {
                packs.append(',');
            }
            packs.append("{\"slug\":")
                    .append(quote(pack.slug()))
                    .append(",\"version\":")
                    .append(quote(pack.version()))
                    .append(",\"files\":[")
                    .append(String.join(
                            ",",
                            pack.files().stream().map(UiFixtureServer::quote).toList()))
                    .append("]}");
        }
        return "{\"prefix\":" + quote(mount.prefix()) + ",\"url\":" + quote(url().toString()) + ",\"assets\":"
                + quote(mount.base()) + ",\"hash\":" + quote(assets.compositionHash()) + ",\"packs\":[" + packs + "]}";
    }

    private String entryDocument() {
        return """
                <!doctype html>
                <html lang="en">
                <head>
                <meta charset="utf-8">
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <meta name="vertique-ui-assets" content="%s">
                <title>Vertique UI fixture</title>
                <script type="application/json" id="vertique-ui-config">%s</script>
                <script type="module" src="%sbootstrap.js"></script>
                </head>
                <body>
                <main id="vertique-fixture-root"></main>
                </body>
                </html>
                """.formatted(mount.base(), stateJson().replace("<", "\\u003c"), mount.prefix());
    }

    private String blockedDocument() {
        return """
                <!doctype html>
                <html lang="en">
                <head>
                <meta charset="utf-8">
                <title>Blocked inline fixture</title>
                <script type="application/json" id="vertique-ui-config">%s</script>
                <script type="module" src="%sbootstrap.js"></script>
                <style>body { background: red; }</style>
                <script>window.inlineScriptRan = true;</script>
                </head>
                <body>
                <main id="vertique-fixture-root" style="color: red"></main>
                </body>
                </html>
                """.formatted(stateJson().replace("<", "\\u003c"), mount.prefix());
    }

    static String quote(String value) {
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20 || c == '<' || c == '>' || c == '&' || c == '\u2028' || c == '\u2029') {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        return sb.append('"').toString();
    }

    public static void main(String[] args) throws IOException {
        String packs = null;
        String prefix = Options.defaults().prefix();
        int port = 0;
        byte[] bootstrap = null;
        String csp = null;
        try {
            for (int i = 0; i < args.length; i += 2) {
                String value = args[i + 1];
                switch (args[i]) {
                    case "--packs" -> packs = value;
                    case "--prefix" -> prefix = value;
                    case "--port" -> port = Integer.parseInt(value);
                    case "--bootstrap" -> bootstrap = Files.readAllBytes(Path.of(value));
                    case "--csp" -> csp = value;
                    default -> throw new IllegalArgumentException("Unknown option " + args[i]);
                }
            }
        } catch (RuntimeException e) {
            System.err.println(
                    "Usage: UiFixtureServer [--packs a,b] [--prefix /ops/] [--port N] [--bootstrap file.js] [--csp policy]");
            System.err.println(e.getMessage());
            System.exit(2);
        }
        ClassLoader loader = UiFixtureServer.class.getClassLoader();
        List<String> slugs = packs != null
                ? List.of(packs.split(","))
                : KNOWN.stream()
                        .filter(slug -> loader.getResource(UiAssets.ROOT + slug + "/manifest.properties") != null)
                        .toList();
        UiAssets assets = UiAssets.of(loader, slugs);
        UiFixtureServer fixture = start(assets, new Options(prefix, port, bootstrap, csp));
        Runtime.getRuntime().addShutdownHook(new Thread(fixture::close));
        System.out.println("READY " + fixture.url());
        System.out.flush();
    }
}
