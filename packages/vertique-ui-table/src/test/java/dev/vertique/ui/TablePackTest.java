package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class TablePackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-table", "index.js", "messages.en.json");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-table", "ui-core", "ui-components");
    }
}
