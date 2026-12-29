// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractProfileIdentity, parseProfileSections } from '../../src/lib/profile-parser';

function makeDoc(bodyHtml: string, title = 'Sami Sayadi | LinkedIn'): Document {
  const doc = document.implementation.createHTMLDocument(title);
  doc.body.innerHTML = bodyHtml;
  return doc;
}

describe('extractProfileIdentity', () => {
  it('extracts name from h1 and headline from profile header', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <h1>Sami Sayadi</h1>
          <div class="text-body-medium break-words">Staff Engineer building local-first tools</div>
        </section>
      </main>
    `);
    expect(extractProfileIdentity(doc)).toEqual({
      name: 'Sami Sayadi',
      headline: 'Staff Engineer building local-first tools',
    });
  });

  it('extracts name and headline from h2 top card when LinkedIn omits h1', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <h2>Judy Nam</h2>
          <div>Product Leader &amp; Advisor</div>
          <a href="/in/judynam/overlay/contact-info/">Contact info</a>
        </section>
      </main>
    `, '(13) Judy Nam | LinkedIn');
    expect(extractProfileIdentity(doc)).toEqual({
      name: 'Judy Nam',
      headline: 'Product Leader & Advisor',
    });
  });

  it('falls back to document title when h1 is absent', () => {
    const doc = makeDoc('<main></main>', '(3) Ada Lovelace | LinkedIn');
    expect(extractProfileIdentity(doc)).toEqual({
      name: 'Ada Lovelace',
    });
  });
});

describe('parseProfileSections', () => {
  it('parses single experience roles, nested company roles, education, and certifications', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <div id="experience"></div>
          <h2><span aria-hidden="true">Experience</span><span class="visually-hidden">Experience</span></h2>
          <ul>
            <li>
              <span aria-hidden="true">Principal Engineer</span>
              <span aria-hidden="true">Acme Corp · Full-time</span>
              <span aria-hidden="true">Jan 2023 - Present · 3 yrs</span>
              <span aria-hidden="true">Paris, France · Hybrid</span>
              <span aria-hidden="true">Led architecture for browser extensions.</span>
            </li>
            <li>
              <span aria-hidden="true">Globex Inc</span>
              <span aria-hidden="true">4 yrs 2 mos</span>
              <span aria-hidden="true">Lyon, France</span>
              <ul>
                <li>
                  <span aria-hidden="true">Senior Engineer</span>
                  <span aria-hidden="true">Mar 2020 - Dec 2022 · 2 yrs 10 mos</span>
                  <span aria-hidden="true">Built search pipeline.</span>
                </li>
                <li>
                  <span aria-hidden="true">Software Engineer</span>
                  <span aria-hidden="true">Nov 2018 - Feb 2020 · 1 yr 4 mos</span>
                  <span aria-hidden="true">Remote</span>
                </li>
              </ul>
            </li>
          </ul>
        </section>

        <section>
          <div id="education"></div>
          <h2><span aria-hidden="true">Education</span></h2>
          <ul>
            <li>
              <span aria-hidden="true">Sorbonne University</span>
              <span aria-hidden="true">Master of Science, Computer Science</span>
              <span aria-hidden="true">2014 - 2016</span>
            </li>
          </ul>
        </section>

        <section>
          <div id="licenses_and_certifications"></div>
          <h2><span aria-hidden="true">Licenses &amp; certifications</span></h2>
          <ul>
            <li>
              <span aria-hidden="true">AWS Certified Solutions Architect</span>
              <span aria-hidden="true">Amazon Web Services (AWS)</span>
              <span aria-hidden="true">Issued May 2024</span>
              <span aria-hidden="true">Credential ID AWS-12345</span>
              <span aria-hidden="true">Show credential</span>
            </li>
          </ul>
        </section>
      </main>
    `);

    const sections = parseProfileSections(doc);
    expect(sections.experience).toEqual([
      {
        company: 'Acme Corp',
        title: 'Principal Engineer',
        dateRange: 'Jan 2023 - Present · 3 yrs',
        location: 'Paris, France · Hybrid',
        description: 'Led architecture for browser extensions.',
      },
      {
        company: 'Globex Inc',
        title: 'Senior Engineer',
        dateRange: 'Mar 2020 - Dec 2022 · 2 yrs 10 mos',
        location: 'Lyon, France',
        description: 'Built search pipeline.',
      },
      {
        company: 'Globex Inc',
        title: 'Software Engineer',
        dateRange: 'Nov 2018 - Feb 2020 · 1 yr 4 mos',
        location: 'Remote',
      },
    ]);

    expect(sections.education).toEqual([
      {
        school: 'Sorbonne University',
        degree: 'Master of Science',
        field: 'Computer Science',
        dates: '2014 - 2016',
      },
    ]);

    expect(sections.certifications).toEqual([
      {
        name: 'AWS Certified Solutions Architect',
        issuer: 'Amazon Web Services (AWS)',
        dates: 'Issued May 2024',
        credentialId: 'AWS-12345',
      },
    ]);
  });

  it('parses 2026 LinkedIn SDUI Experience (entity-collection-item + <p>) and Education (UUID cards)', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <h2>Experience</h2>
          <div componentkey="entity-collection-item--1">
            <p>VP of Marketing</p>
            <p>LinkedIn · Full-time</p>
            <p>May 2025 - Present · 1 yr 8 mos</p>
            <p>Present</p>
          </div>
          <div componentkey="entity-collection-item--2">
            <p>Indeed.com</p>
            <p>Full-time · 4 yrs</p>
            <ul>
              <li>
                <p>Vice President, SMB Marketing</p>
                <p>Jul 2021 - Feb 2023 · 1 yr 8 mos</p>
                <p>San Francisco Bay Area</p>
              </li>
              <li>
                <p>Senior Director</p>
                <p>Jun 2020 - Jul 2021 · 1 yr 2 mos</p>
              </li>
            </ul>
          </div>
        </section>
        <section>
          <h2>Education</h2>
          <div componentkey="8aff6114-e717-4e0c-96d5-273b5aeb7485">
            <div componentkey="f7c5a9ea-b32c-45cd-b972-3dba11f792b6">
              <p>UCLA</p>
              <p>B.S., Biology</p>
            </div>
            <div componentkey="ddadf566-5077-48c0-874b-7edf4ca5de96">
              <p>The Wharton School</p>
              <p>Wharton/Google Marketing Academy</p>
            </div>
          </div>
        </section>
      </main>
    `);
    const sections = parseProfileSections(doc);
    expect(sections.experience).toEqual([
      {
        company: 'LinkedIn',
        title: 'VP of Marketing',
        dateRange: 'May 2025 - Present · 1 yr 8 mos',
      },
      {
        company: 'Indeed.com',
        title: 'Vice President, SMB Marketing',
        dateRange: 'Jul 2021 - Feb 2023 · 1 yr 8 mos',
        location: 'San Francisco Bay Area',
      },
      {
        company: 'Indeed.com',
        title: 'Senior Director',
        dateRange: 'Jun 2020 - Jul 2021 · 1 yr 2 mos',
      },
    ]);
    expect(sections.education).toEqual([
      { school: 'UCLA', degree: 'B.S.', field: 'Biology' },
      { school: 'The Wharton School', degree: 'Wharton/Google Marketing Academy' },
    ]);
    expect(sections.certifications).toEqual([]);
  });

  it('preserves <p> fields when an SDUI card contains a decorative aria-hidden span and does not split bulleted descriptions', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <h2>Experience</h2>
          <div componentkey="entity-collection-item--9">
            <span aria-hidden="true">·</span>
            <p>Staff Engineer</p>
            <p>Acme Corp · Full-time</p>
            <p>Jan 2024 - Present · 2 yrs</p>
            <ul>
              <li><p>Built local-first storage</p></li>
              <li><p>Improved latency by 40%</p></li>
            </ul>
          </div>
        </section>
      </main>
    `);
    const sections = parseProfileSections(doc);
    expect(sections.experience).toHaveLength(1);
    expect(sections.experience[0]).toMatchObject({
      company: 'Acme Corp',
      title: 'Staff Engineer',
      dateRange: 'Jan 2024 - Present · 2 yrs',
    });
  });

  it('omits absent sections cleanly by returning empty arrays (REQ-06)', () => {
    const doc = makeDoc(`
      <main>
        <section>
          <h2>Experience</h2>
          <ul>
            <li>
              <span aria-hidden="true">Founder</span>
              <span aria-hidden="true">Solo Studio</span>
              <span aria-hidden="true">2021 - Present</span>
            </li>
          </ul>
        </section>
      </main>
    `);
    const sections = parseProfileSections(doc);
    expect(sections.experience).toHaveLength(1);
    expect(sections.education).toEqual([]);
    expect(sections.certifications).toEqual([]);
  });
});
