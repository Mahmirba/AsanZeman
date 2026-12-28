package com.sb24.asanzeman.shared.model;

/**
 * A bank service failed technically (timeout, 5xx, circuit open). Reported as 503 "try later". The caller sees only
 * the code and the service; the message, which the logs show, also names the service and what went wrong, e.g.
 * {@code Yaghut is temporarily unavailable: Yaghut fault NoResourceFoundException on POST http://.../user/loginStatic}.
 */
public class TemporarilyUnavailableException extends DomainException {

    public static final String CODE = "service.temporarily-unavailable";

    public TemporarilyUnavailableException(String service, Throwable cause) {
        super(CODE, Kind.TEMPORARILY_UNAVAILABLE, cause, service);
    }

    public String service() {
        return (String) args().get(0);
    }

    @Override
    public String getMessage() {
        Throwable cause = getCause();
        String why = cause == null ? null : cause.getMessage();
        return service() + " is temporarily unavailable" + (why == null || why.isBlank() ? "" : ": " + why);
    }
}
