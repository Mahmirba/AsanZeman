-- The hourly 7-day rule looks for requests by status and registration time.
CREATE INDEX azs.ix_request_status_registered ON azs.request (status, registered_at);
