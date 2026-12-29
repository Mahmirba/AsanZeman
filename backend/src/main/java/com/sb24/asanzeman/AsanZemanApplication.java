package com.sb24.asanzeman;

import com.sb24.asanzeman.shared.config.ServletContainerSettings;
import jakarta.servlet.ServletContext;
import jakarta.servlet.ServletException;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.servlet.support.SpringBootServletInitializer;
import org.springframework.modulith.Modulithic;

/**
 * Asan Zeman core: a Spring Modulith modular monolith (ADR-001) whose modules are the
 * direct sub-packages of this package. Each module is a hexagon (ADR-017):
 * {@code domain} (pure Java), {@code application} (use cases), {@code infrastructure} (adapters).
 *
 * <p>D83: the build is a WAR. Tomcat 11 starts it through {@link SpringBootServletInitializer}; {@code java -jar}
 * (the IDE, mvnw, the systemd unit) still starts it through {@link #main}.
 */
@SpringBootApplication
@Modulithic(systemName = "AsanZeman", sharedModules = "shared")
public class AsanZemanApplication extends SpringBootServletInitializer {

    /** Set by Tomcat before {@link #configure} runs: {@code ""} for ROOT.war, {@code /asanzeman} for asanzeman.war. */
    private String contextPath = "";

    public static void main(String[] args) {
        SpringApplication.run(AsanZemanApplication.class, args);
    }

    @Override
    public void onStartup(ServletContext servletContext) throws ServletException {
        contextPath = servletContext.getContextPath();
        super.onStartup(servletContext);
    }

    @Override
    protected SpringApplicationBuilder configure(SpringApplicationBuilder builder) {
        return builder.sources(AsanZemanApplication.class)
                .initializers(ServletContainerSettings.initializer(contextPath));
    }
}
