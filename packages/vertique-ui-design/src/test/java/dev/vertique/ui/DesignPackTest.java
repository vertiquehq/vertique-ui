package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class DesignPackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-design", "index.js", "theme.css");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-design", "ui-core");
    }
}
