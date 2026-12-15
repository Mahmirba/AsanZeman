package com.sb24.asanzeman.auth.domain.model;

/**
 * A customer some agency has registered a request for (D72): their national code and the mobile saved with their newest
 * request (D21), which is where the login code goes. The mobile is {@code null} when that request has none.
 */
public record RegisteredCustomer(String nationalCode, String mobile) {
}
