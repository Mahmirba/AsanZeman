package com.sb24.asanzeman.shared.web;

import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.core.type.AnnotatedTypeMetadata;

/** Registers a {@link BankApi} or {@link PublicApi} bean only in an instance that serves its part (D59). */
class ApiPartCondition implements Condition {

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
        ApiPart configured = ApiPart.of(context.getEnvironment().getProperty(ApiPart.PROPERTY));
        ApiPart declared = metadata.isAnnotated(BankApi.class.getName()) ? ApiPart.BANK : ApiPart.PUBLIC;
        return configured.serves(declared);
    }
}
