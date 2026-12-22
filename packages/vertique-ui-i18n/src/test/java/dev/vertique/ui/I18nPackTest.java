package dev.vertique.ui;

import java.io.IOException;
import org.junit.jupiter.api.Test;

class I18nPackTest {

    @Test
    void packIsIntactAndComposesWithItsRequirements() throws IOException {
        UiPackChecks.assertIntact("ui-i18n", "index.js");
    }

    @Test
    void packRequiresItsDirectDependencies() throws IOException {
        UiPackChecks.assertRequires("ui-i18n", "ui-core");
    }
}
