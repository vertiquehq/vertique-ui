package dev.vertique.ui;

import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class CorePackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        assertNull(getClass().getResource("/META-INF/vertique-ui/ui-core/runtime-formatjs-intl.js"));
        UiPackChecks.assertIntact("ui-core", "index.js", "transport.js", "runtime-lit.js");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-core");
    }
}
