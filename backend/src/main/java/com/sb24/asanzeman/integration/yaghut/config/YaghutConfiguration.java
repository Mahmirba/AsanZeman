package com.sb24.asanzeman.integration.yaghut.config;

import com.sb24.asanzeman.integration.http.HttpClients;
import com.sb24.asanzeman.integration.http.TlsSkipReporting;
import com.sb24.asanzeman.integration.yaghut.YaghutClient;
import com.sb24.asanzeman.integration.yaghut.YaghutSessionManager;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(YaghutProperties.class)
public class YaghutConfiguration {

    @Bean
    YaghutClient yaghutClient(YaghutProperties p, MeterRegistry meters) {
        // without them every call would go to "null/...", so a start that misses one stops and names it (D82)
        required(p.thirdpartyBaseUrl(), "thirdparty-base-url",
                "the third-party login and the business calls, ending in /saman");
        required(p.mobiletBaseUrl(), "mobilet-base-url", "the mobilet login of agencies, ending in /samanIB");
        TlsSkipReporting.report("yaghut", p.tls().skipVerify(), meters);
        return new YaghutClient(HttpClients.restClient(p.connectTimeout(), p.readTimeout(), p.tls().skipVerify()),
                p.thirdpartyBaseUrl(), p.mobiletBaseUrl());
    }

    private static void required(String value, String name, String what) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("azs.integration.yaghut." + name + " is not set: Yaghut's address for "
                    + what + " (D82; it replaces base-url and login-base-url)");
        }
    }

    @Bean
    YaghutSessionManager yaghutSessionManager(YaghutClient client, YaghutProperties p) {
        return new YaghutSessionManager(client, p.technicalUser().username(), p.technicalUser().password(),
                Clock.systemUTC());
    }
}
