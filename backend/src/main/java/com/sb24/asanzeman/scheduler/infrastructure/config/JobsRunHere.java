package com.sb24.asanzeman.scheduler.infrastructure.config;

import com.sb24.asanzeman.shared.web.ApiPart;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.env.Environment;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * Whether this server runs the scheduled jobs: only a server of the bank part (or {@link ApiPart#ALL}, development and
 * tests) does, and only while {@code azs.scheduler.enabled} is not {@code false} (D60). A public (DMZ) server runs no job,
 * so it never uses Yaghut's technical account; ShedLock still keeps each job to one bank server at a time (D41).
 */
public class JobsRunHere implements Condition {

    public static final String ENABLED = "azs.scheduler.enabled";

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        return runsJobs(context.getEnvironment());
    }

    static boolean runsJobs(Environment environment) {
        return environment.getProperty(ENABLED, Boolean.class, true)
                && ApiPart.of(environment.getProperty(ApiPart.PROPERTY)).serves(ApiPart.BANK);
    }
}
