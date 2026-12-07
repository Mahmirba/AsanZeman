package com.sb24.asanzeman.shared.web;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.context.annotation.Conditional;

/** A controller of the public part, the agency and customer panels (D59): it exists only when {@code azs.api.part} is PUBLIC or ALL. */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@Conditional(ApiPartCondition.class)
public @interface PublicApi {
}
