package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class FormsPackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-forms", "index.js", "messages.en.json");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-forms", "ui-core", "ui-components", "ui-time");
    }
}
