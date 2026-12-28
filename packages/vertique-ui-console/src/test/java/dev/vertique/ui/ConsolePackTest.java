package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class ConsolePackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-console", "index.js", "messages.en.json");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-console", "ui-core", "ui-components");
    }
}
