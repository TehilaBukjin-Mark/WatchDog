
const express = require('express');
const controller = require('./shared-subscription.controller');

const router = express.Router();

router.post('/:id/participants', controller.addParticipants);

router.patch('/:id/participants/invitation', controller.respondToInvitation);

router.patch('/:id/participants/payment', controller.updatePaymentStatus);

router.delete('/:id/participants/:identifier', controller.removeParticipant);

module.exports = router;
