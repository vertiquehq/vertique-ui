package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class ComponentsPackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-components", "index.js");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-components", "ui-core", "ui-design");
    }
}
