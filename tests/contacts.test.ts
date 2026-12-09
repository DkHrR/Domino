import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import contactsJson from '../src/data/contacts.json';
import type { EmergencyContactsMap } from '../src/types/graph';

describe('Emergency Contacts & EmergencyModal Rendering (Step 7)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('../src/data/contacts.json');
  });

  it('stores verified official values, verifiedOn, and source URLs in contacts.json', () => {
    const contacts: EmergencyContactsMap = contactsJson;

    expect(contacts.national_cybercrime_helpline).toEqual({
      name: 'National Cybercrime Helpline',
      value: '1930',
      verified: true,
      verifiedOn: '2026-11-26',
      source: 'https://www.mha.gov.in/MHA1/Par2017/pdfs/par2022-pdfs/RS06042022/3908.pdf',
    });

    expect(contacts.cybercrime_portal).toEqual({
      name: 'National Cybercrime Reporting Portal',
      value: 'https://cybercrime.gov.in',
      verified: true,
      verifiedOn: '2026-11-26',
      source: 'https://www.mha.gov.in/MHA1/Par2017/pdfs/par2022-pdfs/RS06042022/3908.pdf',
    });

    expect(contacts.phone_block_portal).toEqual({
      name: 'Sanchar Saathi / Phone Block Portal',
      value: 'https://sancharsaathi.gov.in',
      verified: true,
      verifiedOn: '2026-11-26',
      source: 'https://ceir.sancharsaathi.gov.in/HelpDocuments/English/CEIR_Mobile_User_Manual_English_v02.pdf',
    });

    expect(contacts.bank_helpline_note).toEqual({
      name: 'Bank Emergency Helpline',
      value: 'Use the number printed on your card or passbook',
      verified: false,
    });
  });

  it('renders real contact values in EmergencyModal without any "Add before printing" placeholder', async () => {
    vi.resetModules();
    const { EmergencyModal } = await import('../src/components/EmergencyModal');
    const html = renderToStaticMarkup(
      React.createElement(EmergencyModal, {
        isOpen: true,
        onClose: () => {},
        attackName: 'Sim swap fraud',
        emergencyActions: [],
      })
    );

    expect(html).toContain('1930');
    expect(html).toContain('https://cybercrime.gov.in');
    expect(html).toContain('https://sancharsaathi.gov.in');
    expect(html).toContain('Use the number printed on your card or passbook');
    expect(html.toLowerCase()).not.toContain('add before printing');
  });

  it('shows the "Add before printing" placeholder for any contact whose value is empty', async () => {
    vi.resetModules();
    vi.doMock('../src/data/contacts.json', () => ({
      default: {
        national_cybercrime_helpline: {
          name: 'National Cybercrime Helpline',
          value: '',
          verified: false,
        },
        cybercrime_portal: {
          name: 'National Cybercrime Reporting Portal',
          value: '',
          verified: false,
        },
        phone_block_portal: {
          name: 'Sanchar Saathi / Phone Block Portal',
          value: '',
          verified: false,
        },
        bank_helpline_note: {
          name: 'Bank Emergency Helpline',
          value: 'Use the number printed on your card or passbook',
          verified: false,
        },
      },
    }));

    const { EmergencyModal } = await import('../src/components/EmergencyModal');
    const html = renderToStaticMarkup(
      React.createElement(EmergencyModal, {
        isOpen: true,
        onClose: () => {},
        attackName: 'Sim swap fraud',
        emergencyActions: [],
      })
    );

    expect(html).toContain('[Add before printing: call 1930 / local cyber cell]');
    expect(html).toContain('[Add before printing: cybercrime.gov.in]');
    expect(html).toContain('[Add before printing: sancharsaathi.gov.in]');
  });
});
