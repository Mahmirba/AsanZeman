package com.sb24.asanzeman.request.domain.model;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * A request as the branch works on it (4.1, 4.2, 4.4): the request, who holds it (or {@code null}), and the branch that
 * handles it now (its own branch or the one that replaced it). The same steps serve the request and its revocation
 * stage (D73). Every step checks, in this order: the user's branch may act on the request; then the request is where
 * the step needs it; then the user owns it. All the steps return a new {@code Review}; nothing here is saved.
 */
public record Review(Request request, ReviewLock lock, String handlingBranch) {

    /** The branch rule (4.4): the original branch, even if closed, or the branch that handles it now. */
    public boolean canAct(BranchUser user) {
        return user.branchCode().equals(request.branchCode()) || user.branchCode().equals(handlingBranch);
    }

    /**
     * «اقدام»: takes a request, or its revocation, waiting in the queue. Taking one the user already holds is fine (they
     * come back to it); taking one someone else holds is refused with the holder's name.
     */
    public Review take(BranchUser user, Instant now) {
        requireBranch(user);
        if (lock != null) {
            if (!lock.heldBy(user)) {
                throw new RequestLockedByOtherException(lock);
            }
            return with(request, lock.touched(now));
        }
        return with(request.reviewStarted(), new ReviewLock(user.id(), user.name(), now, now));
    }

    /** «رد»: the holder rejects the request (it ends) or its revocation (it is issued again); the lock is cleared. */
    public Review reject(BranchUser user) {
        requireHolder(user);
        return with(request.rejectedByBranch(), null);
    }

    /** The holder entered the guarantee number: «صادر شده»; the lock is cleared. */
    public Review issue(BranchUser user) {
        requireHolder(user);
        return with(request.issued(), null);
    }

    /** The holder revoked the guarantee in Farangin and confirms it: «ابطال شده»; the lock is cleared. */
    public Review completeRevocation(BranchUser user) {
        requireHolder(user);
        return with(request.revoked(), null);
    }

    /** «لغو اقدام»: back to the queue, the lock cleared. */
    public Review abandon(BranchUser user) {
        requireHolder(user);
        return with(request.releasedToBranch(), null);
    }

    /** An admin takes the request out of anybody's hands: back to the queue it was taken from. */
    public Review forceRelease() {
        if (lock == null) {
            throw new RequestNotReviewableException("nobody holds the request");
        }
        return with(request.releasedToBranch(), null);
    }

    /** A request in action that its holder has left alone for {@code idle} goes back to its queue (4.1, D66, D73). */
    public Optional<Review> autoReleased(Instant now, Duration idle) {
        boolean abandoned = lock != null && request.inAction() && !lock.lastActivityAt().plus(idle).isAfter(now);
        return abandoned ? Optional.of(with(request.releasedToBranch(), null)) : Optional.empty();
    }

    private Review with(Request newRequest, ReviewLock newLock) {
        return new Review(newRequest, newLock, handlingBranch);
    }

    private void requireBranch(BranchUser user) {
        if (!canAct(user)) {
            throw new NotYourBranchException();
        }
    }

    private void requireHolder(BranchUser user) {
        requireBranch(user);
        if (lock == null) {
            throw new RequestNotReviewableException("the request was not taken with «اقدام»");
        }
        if (!lock.heldBy(user)) {
            throw new RequestLockedByOtherException(lock);
        }
    }
}
