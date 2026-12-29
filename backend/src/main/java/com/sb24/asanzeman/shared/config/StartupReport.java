package com.sb24.asanzeman.shared.config;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * D80: one line, {@code ASAN ZEMAN IS READY ...}, once the application has started completely (the database is
 * migrated, both ports listen and it takes requests), with what someone starting it wants to check: the addresses,
 * the Swagger page, the database and schema, and how long the start took. A start that fails never logs it, so its
 * absence is itself the sign. The JDBC URL is shown without any user or password written into it.
 */
@Component
public class StartupReport {

    static final String READY = "ASAN ZEMAN IS READY";
    private static final Logger log = LoggerFactory.getLogger(StartupReport.class);

    private final Environment env;

    public StartupReport(Environment env) {
        this.env = env;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.HIGHEST_PRECEDENCE)
    public void ready(ApplicationReadyEvent event) {
        log.info(report(event.getTimeTaken()));
    }

    String report(Duration took) {
        String host = host();
        String port = env.getProperty("local.server.port", env.getProperty("server.port", "8080"));
        String managementPort = env.getProperty("local.management.port", env.getProperty("management.server.port"));
        // in Tomcat (D83) the context path is the WAR's name, not a property: ServletContainerSettings passes it on
        String context = env.getProperty(ServletContainerSettings.CONTEXT_PATH,
                env.getProperty("server.servlet.context-path", ""));
        String api = "http://" + host + ":" + port + context;
        boolean ownPort = managementPort != null && !managementPort.equals(port);
        StringBuilder line = new StringBuilder(READY)
                .append(" in ").append(seconds(took))
                .append(" | API ").append(api).append("/api")
                .append(" | health ").append(ownPort ? "http://" + host + ":" + managementPort : api)
                .append("/actuator/health")
                .append(" | Swagger ").append(swagger(api))
                .append(" | database ").append(jdbcUrl(env.getProperty("spring.datasource.url")))
                .append(" schema ").append(env.getProperty("azs.db.schema", "?"))
                .append(" | Java ").append(Runtime.version())
                .append(" | PID ").append(ProcessHandle.current().pid());
        return line.toString();
    }

    private String swagger(String api) {
        boolean docs = env.getProperty("springdoc.api-docs.enabled", Boolean.class, true);
        boolean page = env.getProperty("springdoc.swagger-ui.enabled", Boolean.class, true);
        if (!docs) {
            return "off";
        }
        return page ? api + env.getProperty("springdoc.swagger-ui.path", "/swagger-ui.html")
                : "page off, JSON " + api + env.getProperty("springdoc.api-docs.path", "/v3/api-docs");
    }

    /** {@code jdbc:oracle:thin:user/password@host...} becomes {@code jdbc:oracle:thin:***@host...}. */
    static String jdbcUrl(String url) {
        if (url == null) {
            return "?";
        }
        return url.replaceFirst("(?i)^(jdbc:oracle:thin:)[^@]+@", "$1***@")
                .replaceFirst("(?i)(password=)[^;&)]*", "$1***");
    }

    private static String seconds(Duration took) {
        return took == null ? "?" : String.format(Locale.ROOT, "%.1f s", took.toMillis() / 1000.0);
    }

    private String host() {
        String address = env.getProperty("server.address");
        if (address != null && !address.isBlank() && !"0.0.0.0".equals(address)) {
            return address;
        }
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (UnknownHostException e) {
            return "localhost";
        }
    }
}
