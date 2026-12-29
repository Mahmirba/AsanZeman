package com.sb24.asanzeman.shared.config;

import java.util.Map;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * D83: what changes when the WAR runs inside Tomcat instead of on its own. Only used by the servlet initializer, so a
 * {@code java -jar} start never sees it.
 *
 * <ul>
 *   <li>Tomcat owns the ports: the application cannot open a second one for the actuator, so
 *       {@code management.server.port} is set to the main port, whatever the configuration file says (8081 is for a
 *       {@code java -jar} start). Health and metrics are then {@code /actuator/...} on Tomcat's port.</li>
 *   <li>{@link #CONTEXT_PATH} is the path Tomcat serves the application under, for the "ready" line.</li>
 * </ul>
 */
public final class ServletContainerSettings {

    /** The context path Tomcat gave the application: {@code ""} for ROOT.war. */
    public static final String CONTEXT_PATH = "azs.servlet.context-path";
    static final String SOURCE = "azsServletContainer";

    private ServletContainerSettings() {
    }

    public static ApplicationContextInitializer<ConfigurableApplicationContext> initializer(String contextPath) {
        return context -> apply(context.getEnvironment(), contextPath);
    }

    static void apply(ConfigurableEnvironment env, String contextPath) {
        String port = env.getProperty("server.port", "8080");
        env.getPropertySources().addFirst(new MapPropertySource(SOURCE, Map.of(
                "management.server.port", port,
                CONTEXT_PATH, contextPath == null ? "" : contextPath)));
    }
}
