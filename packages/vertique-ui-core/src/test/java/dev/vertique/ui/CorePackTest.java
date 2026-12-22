package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class CorePackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-core", "index.js", "transport.js", "runtime-lit.js", "runtime-formatjs-intl.js");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-core");
    }
}
