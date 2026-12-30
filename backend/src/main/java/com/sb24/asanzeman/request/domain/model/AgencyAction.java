package com.sb24.asanzeman.request.domain.model;

/**
 * The action the agency confirmed on a request (D86): the server still decides from the status under the row lock
 * (D73), and refuses when the status no longer allows the confirmed action.
 */
public enum AgencyAction {
    /** «ثبت درخواست انصراف»: a request no branch user has taken yet. */
    CANCEL,
    /** «ثبت درخواست ابطال»: an issued guarantee. */
    REVOKE
}
