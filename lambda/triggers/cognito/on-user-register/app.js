"use strict";

const dynamoUserLib = require('dynamodb/dynamo-entities/user/index');

/*
 * Cognito PostConfirmation: creates the account's rows (USER#<ulid>: INFO, COGNITO_DATA#<sub>,
 * NOTIFICATION_SETTINGS), or joins this login to the account that already has the same email.
 * Keep in step with the backend's createUserRecordsFromCognito (../ceseelia_backend, layers/aws/
 * dynamodb/dynamo-entities/user), which creates the same rows if this trigger failed.
 *   - 1.1c: nothing is written unless Cognito says the email is verified, so an unverified email
 *     from another sign-in method (Google) can never be joined to someone else's account.
 *   - Z10 (2026-12-09): names from the standard given_name / family_name (sign-up form, Google),
 *     else the old custom:userName "First Last".
 */
exports.lambdaHandler = async (event, context, callback) => {
    const attrs = event.request.userAttributes || {};
    const cognitoId = attrs.sub;
    const userEmail = (attrs.email || "").trim().toLowerCase();

    if (!cognitoId || !userEmail || attrs.email_verified !== "true") {
        console.warn("Account not created: email missing or not verified", { triggerSource: event.triggerSource });
        callback(null, event);
        return;
    }

    let userSocialProviderName = "";
    let userSocialProviderType = "";
    let userSocialProviderUserId = "";
    if (attrs.identities) {
        try {
            const identity = JSON.parse(attrs.identities)[0] || {};
            userSocialProviderName = identity.providerName || "";
            userSocialProviderType = identity.providerType || "";
            userSocialProviderUserId = identity.userId || "";
        } catch (e) {
            console.error("Unreadable identities", e);
        }
    }

    try {
        await dynamoUserLib.registerUser(
            dynamoUserLib.namesFromAttributes(attrs),
            userEmail,
            cognitoId,
            userSocialProviderName,
            userSocialProviderType,
            userSocialProviderUserId
        );
    } catch (e) {
        // The backend's get-my-profile creates the rows on first use if this failed.
        console.error("User may already be registered", e);
    }

    callback(null, event);
};
