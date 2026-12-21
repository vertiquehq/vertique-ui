package dev.vertique.ui;

/** An installed UI asset pack or a requested composition is invalid. Thrown only while a host starts. */
public final class UiAssetsException extends IllegalStateException {

    private static final long serialVersionUID = 1L;

    UiAssetsException(String message) {
        super(message);
    }
}
