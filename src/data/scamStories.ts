import { AttackType } from '../types/graph';

export interface ScamStory {
  id: string;
  title: string;
  scenario: string;
  question: string;
  choices: readonly [string, string];
  closestAttack: AttackType;
}

export const OTHER_CHOICE_RESPONSE =
  'Good call. When unsure, hang up or close it and call 1930 or your bank on the number printed on your card.';

export const SCAM_STORIES: readonly ScamStory[] = [
  {
    id: 'fake_kyc_message',
    title: 'Fake KYC message',
    scenario:
      'You get an SMS saying your bank account will be blocked today unless you update KYC. It gives a link to a look-alike login page. You have not checked your official bank app yet.',
    question: 'What do you do next?',
    choices: [
      'Open the link and enter your login',
      'Close the SMS and check your bank app or card number',
    ],
    closestAttack: 'password_leaked',
  },
  {
    id: 'fake_support_call',
    title: 'Fake support call',
    scenario:
      'A caller says they are from customer care or the police. They ask you to install a screen-sharing app so they can fix an issue. Someone watching your screen may see codes and control your device.',
    question: 'What do you do next?',
    choices: [
      'Install the screen-sharing app',
      'Hang up and call the number printed on your card',
    ],
    closestAttack: 'phone_stolen',
  },
  {
    id: 'sim_upgrade_call',
    title: 'SIM upgrade call',
    scenario:
      'A caller says your SIM must be upgraded to 5G right away or your number will stop. They ask you to share a code or press a key on your phone. That may move your phone number to another SIM in this model.',
    question: 'What do you do next?',
    choices: [
      'Share the code or press the key',
      'End the call without sharing any code',
    ],
    closestAttack: 'sim_swap',
  },
  {
    id: 'locked_email_notice',
    title: 'Locked email notice',
    scenario:
      'An email warns that your email account will close unless you verify now. It asks you to click and log in right away. If that inbox is taken over, other accounts may also be exposed.',
    question: 'What do you do next?',
    choices: [
      'Click and log in',
      'Close the message and open your email settings directly',
    ],
    closestAttack: 'email_hacked',
  },
];
