import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { validateEnv } from '../src/config/env.js';
import ActivityLog from '../src/models/ActivityLog.js';
import Document from '../src/models/Document.js';
import DocumentAssignment from '../src/models/DocumentAssignment.js';
import DocumentField from '../src/models/DocumentField.js';
import DocumentRevision from '../src/models/DocumentRevision.js';
import DocumentSubmission from '../src/models/DocumentSubmission.js';
import RevokedToken from '../src/models/RevokedToken.js';
import User from '../src/models/User.js';
import { inspectPdfBuffer } from '../src/services/pdfService.js';
import {
  deleteGridFsFileIfExists,
  deletePrivateFileIfExists,
  ensureUploadDirectories,
  readGridFsFile,
  readPrivateFile,
  writeGridFsFile,
} from '../src/utils/fileStorage.js';
import { ensureSeedSuperAdmin } from '../src/utils/seedAdmin.js';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCKAoFF72G7AAAAAElFTkSuQmCC';

async function buildEditableTestPdf() {
  const doc = await PDFDocument.create();
  const page1 = doc.addPage([612, 792]);
  const page2 = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);

  page1.drawText('Test AcroForm Document - Page 1', { x: 50, y: 740, size: 16, font });
  page2.drawText('Test AcroForm Document - Page 2', { x: 50, y: 740, size: 16, font });

  const form = doc.getForm();
  const nameField = form.createTextField('employee_name');
  nameField.addToPage(page1, { x: 50, y: 680, width: 220, height: 24 });

  const dateField = form.createTextField('start_date');
  dateField.addToPage(page1, { x: 300, y: 680, width: 140, height: 24 });

  const checkField = form.createCheckBox('policy_agreed');
  checkField.addToPage(page1, { x: 50, y: 620, width: 18, height: 18 });

  const radioGroup = form.createRadioGroup('work_mode');
  radioGroup.addOptionToPage('Remote', page1, { x: 50, y: 570, width: 16, height: 16 });
  radioGroup.addOptionToPage('Onsite', page1, { x: 140, y: 570, width: 16, height: 16 });

  const dropdown = form.createDropdown('department');
  dropdown.addOptions(['Engineering', 'Design', 'Operations']);
  dropdown.addToPage(page2, { x: 50, y: 680, width: 200, height: 26 });

  const sigWidget = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Widget',
    FT: 'Sig',
    T: PDFString.of('employee_signature'),
    TU: PDFString.of('Employee Signature'),
    Rect: [50, 580, 250, 640],
    P: page2.ref,
  });
  const sigRef = doc.context.register(sigWidget);
  page2.node.Annots().push(sigRef);
  doc.catalog.lookup(PDFName.of('AcroForm')).lookup(PDFName.of('Fields')).push(sigRef);

  return Buffer.from(await doc.save());
}

async function buildFlatTestPdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('Scanned / Flat Non-Editable PDF', { x: 50, y: 720, size: 16, font });
  return Buffer.from(await doc.save());
}

describe('DocVault API & AcroForm PDF Integration Suite', () => {
  const createdUserIds = [];
  const createdDocIds = [];
  const filesToCleanup = [];
  const createdLogActors = [];

  let adminToken = '';
  let staffAToken = '';
  let staffBToken = '';
  let staffAId = '';
  let staffBId = '';
  let acroDocId = '';
  let flatDocId = '';
  let assignmentAId = '';
  let assignmentBId = '';

  before(async () => {
    validateEnv();
    await ensureUploadDirectories();
    await connectDB();
    await ensureSeedSuperAdmin();
  });

  after(async () => {
    // Cleanup only records created by this test run
    if (createdDocIds.length) {
      const assignments = await DocumentAssignment.find({ documentId: { $in: createdDocIds } });
      const revisions = await DocumentRevision.find({ documentId: { $in: createdDocIds } });
      const submissions = await DocumentSubmission.find({ documentId: { $in: createdDocIds } });

      assignments.forEach((a) => {
        if (a.workingFilePath) filesToCleanup.push(a.workingFilePath);
        if (a.submittedFilePath) filesToCleanup.push(a.submittedFilePath);
      });
      revisions.forEach((r) => {
        if (r.filePath) filesToCleanup.push(r.filePath);
      });
      submissions.forEach((s) => {
        if (s.pdfFilePath) filesToCleanup.push(s.pdfFilePath);
      });

      const docs = await Document.find({ _id: { $in: createdDocIds } });
      docs.forEach((d) => {
        if (d.storedOriginalPath) filesToCleanup.push(d.storedOriginalPath);
      });

      await Promise.all([
        DocumentField.deleteMany({ documentId: { $in: createdDocIds } }),
        DocumentRevision.deleteMany({ documentId: { $in: createdDocIds } }),
        DocumentSubmission.deleteMany({ documentId: { $in: createdDocIds } }),
        DocumentAssignment.deleteMany({ documentId: { $in: createdDocIds } }),
        Document.deleteMany({ _id: { $in: createdDocIds } }),
      ]);
    }

    if (createdUserIds.length) {
      await RevokedToken.deleteMany({ userId: { $in: createdUserIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }

    // Remove test-specific audit logs via raw collection so schema immutability remains enforced in app code
    if (createdDocIds.length || createdUserIds.length) {
      await ActivityLog.collection.deleteMany({
        $or: [
          { documentId: { $in: createdDocIds } },
          { actorId: { $in: createdUserIds } },
          { targetStaffId: { $in: createdUserIds } },
          ...(createdLogActors.length ? [{ _id: { $in: createdLogActors } }] : []),
        ],
      });
    }

    await Promise.all([...new Set(filesToCleanup)].map((fp) => deletePrivateFileIfExists(fp)));
    await disconnectDB();
  });

  it('logs in Super Admin and creates/manages staff accounts', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: process.env.ADMIN_SEED_EMAIL || 'admin@docvault.local',
      password: process.env.ADMIN_SEED_PASSWORD || 'Admin@12345',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.role, 'super_admin');
    adminToken = loginRes.body.token;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.role, 'super_admin');

    const uniq = Date.now();
    const staffARes = await request(app)
      .post('/api/admin/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Staff Alpha',
        email: `alpha_${uniq}@docvault.test`,
        password: 'StaffPass123!',
        department: 'Engineering',
        jobTitle: 'Analyst',
      });
    assert.equal(staffARes.status, 201);
    staffAId = staffARes.body.staff._id;
    createdUserIds.push(staffARes.body.staff._id);

    const staffBRes = await request(app)
      .post('/api/admin/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Staff Beta',
        email: `beta_${uniq}@docvault.test`,
        password: 'StaffPass123!',
        department: 'Finance',
        jobTitle: 'Specialist',
      });
    assert.equal(staffBRes.status, 201);
    staffBId = staffBRes.body.staff._id;
    createdUserIds.push(staffBRes.body.staff._id);

    // Deactivate Staff B and verify login is blocked
    const deactRes = await request(app)
      .put(`/api/admin/staff/${staffBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'inactive' });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.staff.status, 'inactive');

    const blockedLogin = await request(app).post('/api/auth/login').send({
      email: `beta_${uniq}@docvault.test`,
      password: 'StaffPass123!',
    });
    assert.equal(blockedLogin.status, 403);

    // Reactivate Staff B and log both staff in
    const reactRes = await request(app)
      .put(`/api/admin/staff/${staffBId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'active' });
    assert.equal(reactRes.status, 200);

    const loginA = await request(app).post('/api/auth/login').send({
      email: `alpha_${uniq}@docvault.test`,
      password: 'StaffPass123!',
    });
    assert.equal(loginA.status, 200);
    staffAToken = loginA.body.token;

    const loginB = await request(app).post('/api/auth/login').send({
      email: `beta_${uniq}@docvault.test`,
      password: 'StaffPass123!',
    });
    assert.equal(loginB.status, 200);
    staffBToken = loginB.body.token;
  });

  it('rejects non-PDF files, warns on flat PDFs, and extracts AcroForm fields on editable PDFs', async () => {
    const invalidRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('not a pdf'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(invalidRes.status, 400);

    const flatBuffer = await buildFlatTestPdf();
    const flatRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Flat Scanned Test PDF')
      .attach('file', flatBuffer, { filename: 'flat_test.pdf', contentType: 'application/pdf' });
    assert.equal(flatRes.status, 201);
    assert.equal(flatRes.body.document.isEditableAcroForm, false);
    assert.equal(flatRes.body.document.allowOverlayMode, true);
    assert.equal(flatRes.body.document.editabilityStatus, 'non_editable_flat');
    assert.ok(flatRes.body.warnings.length > 0);
    assert.ok(flatRes.body.autoAssignedCount >= 2);
    flatDocId = flatRes.body.document._id;
    createdDocIds.push(flatRes.body.document._id);

    const acroBuffer = await buildEditableTestPdf();
    const inspectRes = await request(app)
      .post('/api/admin/documents/inspect')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', acroBuffer, { filename: 'acro_form.pdf', contentType: 'application/pdf' });
    assert.equal(inspectRes.status, 200);
    assert.equal(inspectRes.body.inspection.isEditableAcroForm, true);
    assert.equal(inspectRes.body.inspection.detectedFieldCount, 6);

    const uploadRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Onboarding Packet AcroForm')
      .field('instructions', 'Complete all fields accurately and sign page 2.')
      .field('autoAssign', 'false')
      .attach('file', acroBuffer, { filename: 'onboarding_packet.pdf', contentType: 'application/pdf' });
    assert.equal(uploadRes.status, 201);
    assert.equal(uploadRes.body.document.isEditableAcroForm, true);
    assert.equal(uploadRes.body.document.detectedFieldCount, 6);
    assert.equal(uploadRes.body.autoAssignedCount, 0);
    acroDocId = uploadRes.body.document._id;
    createdDocIds.push(uploadRes.body.document._id);
  });

  it('assigns PDF to multiple staff with isolated copies and enforces authorization', async () => {
    const assignRes = await request(app)
      .post(`/api/admin/documents/${acroDocId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        staffIds: [staffAId, staffBId],
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        instructions: 'Please submit by end of week.',
      });
    assert.equal(assignRes.status, 201);
    assert.equal(assignRes.body.newlyAssignedCount, 2);

    const listA = await request(app)
      .get('/api/staff/documents')
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(listA.status, 200);
    const assignItemA = listA.body.items.find((item) => item.documentId === acroDocId);
    assert.ok(assignItemA);
    assignmentAId = assignItemA._id;

    const listB = await request(app)
      .get('/api/staff/documents')
      .set('Authorization', `Bearer ${staffBToken}`);
    assert.equal(listB.status, 200);
    const assignItemB = listB.body.items.find((item) => item.documentId === acroDocId);
    assert.ok(assignItemB);
    assignmentBId = assignItemB._id;

    // Staff cannot access Admin routes
    const adminForbidden = await request(app)
      .get('/api/admin/staff')
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(adminForbidden.status, 403);

    // Staff B cannot access Staff A's assignment editor or PDF stream
    const crossEditor = await request(app)
      .get(`/api/staff/documents/${assignmentAId}/editor`)
      .set('Authorization', `Bearer ${staffBToken}`);
    assert.equal(crossEditor.status, 403);

    const crossPdf = await request(app)
      .get(`/api/documents/${assignmentAId}/pdf`)
      .set('Authorization', `Bearer ${staffBToken}`);
    assert.equal(crossPdf.status, 403);
  });

  it('saves real AcroForm drafts, isolates staff copies, submits & locks PDF, and supports Admin compare & reopen', async () => {
    const editorRes = await request(app)
      .get(`/api/staff/documents/${assignmentAId}/editor`)
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(editorRes.status, 200);
    assert.equal(editorRes.body.masterFields.length, 6);

    // Save Draft
    const draftPayload = {
      fieldValues: {
        employee_name: 'Alpha Tester',
        start_date: '2026-12-15',
        policy_agreed: true,
        work_mode: 'Remote',
        department: 'Engineering',
        employee_signature: TINY_PNG_DATA_URL,
      },
    };
    const draftRes = await request(app)
      .post(`/api/staff/documents/${assignmentAId}/save-draft`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .send(draftPayload);
    assert.equal(draftRes.status, 200);
    assert.equal(draftRes.body.assignment.status, 'in_progress');
    assert.equal(draftRes.body.diffsCount, 6);

    // Verify actual working PDF file on disk has updated AcroForm values
    const assignARecord = await DocumentAssignment.findById(assignmentAId);
    const workingBufA = await readPrivateFile(assignARecord.workingFilePath);
    const inspectedDraftA = await inspectPdfBuffer(workingBufA);
    const draftMapA = Object.fromEntries(inspectedDraftA.fields.map((f) => [f.fieldName, f.defaultValue]));
    assert.equal(draftMapA.employee_name, 'Alpha Tester');
    assert.equal(draftMapA.start_date, '2026-12-15');
    assert.equal(draftMapA.policy_agreed, true);
    assert.equal(draftMapA.work_mode, 'Remote');
    assert.equal(draftMapA.department, 'Engineering');

    // Verify Staff B's working copy remained untouched
    const assignBRecord = await DocumentAssignment.findById(assignmentBId);
    const workingBufB = await readPrivateFile(assignBRecord.workingFilePath);
    const inspectedDraftB = await inspectPdfBuffer(workingBufB);
    const draftMapB = Object.fromEntries(inspectedDraftB.fields.map((f) => [f.fieldName, f.defaultValue]));
    assert.equal(draftMapB.employee_name, '');

    // Submit & Lock Staff A
    const submitRes = await request(app)
      .post(`/api/staff/documents/${assignmentAId}/submit`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        fieldValues: {
          employee_name: 'Alpha Tester Final',
        },
      });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.assignment.status, 'locked');
    assert.equal(submitRes.body.assignment.isLocked, true);

    // Verify submitted PDF is flattened (0 editable AcroForm fields remaining)
    const submittedAssignA = await DocumentAssignment.findById(assignmentAId);
    const submittedBuf = await readPrivateFile(submittedAssignA.submittedFilePath);
    const inspectedSubmitted = await inspectPdfBuffer(submittedBuf);
    assert.equal(inspectedSubmitted.detectedFieldCount, 0);

    // Editing after submission must fail with 403
    const blockedDraft = await request(app)
      .post(`/api/staff/documents/${assignmentAId}/save-draft`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({ fieldValues: { employee_name: 'Tamper Attempt' } });
    assert.equal(blockedDraft.status, 403);

    // Staff can download their submitted PDF
    const downloadStaffRes = await request(app)
      .get(`/api/documents/${assignmentAId}/pdf?version=submitted&download=1`)
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(downloadStaffRes.status, 200);
    assert.equal(downloadStaffRes.headers['content-type'], 'application/pdf');

    // Admin views submissions & field values
    const subsRes = await request(app)
      .get(`/api/admin/documents/${acroDocId}/submissions`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(subsRes.status, 200);
    const subA = subsRes.body.assignments.find((a) => a._id === assignmentAId);
    assert.ok(subA);
    assert.equal(subA.draftValues.employee_name, 'Alpha Tester Final');

    // Admin views activity logs
    const actRes = await request(app)
      .get(`/api/admin/documents/${acroDocId}/activity`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(actRes.status, 200);
    const actions = actRes.body.logs.map((l) => l.action);
    assert.ok(actions.includes('DOCUMENT_UPLOADED'));
    assert.ok(actions.includes('DOCUMENT_ASSIGNED'));
    assert.ok(actions.includes('FIELD_UPDATED'));
    assert.ok(actions.includes('DOCUMENT_SUBMITTED'));
    assert.ok(actions.includes('DOCUMENT_LOCKED'));
    assert.ok(actions.includes('PDF_DOWNLOADED'));

    // Admin reopens Staff A's locked document
    const reopenRes = await request(app)
      .post(`/api/admin/documents/${acroDocId}/reopen`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ assignmentId: assignmentAId, reason: 'Please update start date' });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.body.assignment.status, 'reopened');
    assert.equal(reopenRes.body.assignment.isLocked, false);

    // Working PDF must be editable again with Staff A's prior values preserved
    const reopenedRecord = await DocumentAssignment.findById(assignmentAId);
    const reopenedWorkingBuf = await readPrivateFile(reopenedRecord.workingFilePath);
    const inspectedReopened = await inspectPdfBuffer(reopenedWorkingBuf);
    assert.equal(inspectedReopened.detectedFieldCount, 6);
    const reopenedMap = Object.fromEntries(inspectedReopened.fields.map((f) => [f.fieldName, f.defaultValue]));
    assert.equal(reopenedMap.employee_name, 'Alpha Tester Final');

    // Staff A resubmits after reopen
    const resubmitRes = await request(app)
      .post(`/api/staff/documents/${assignmentAId}/submit`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({ fieldValues: { start_date: '2026-12-20' } });
    assert.equal(resubmitRes.status, 200);
    assert.equal(resubmitRes.body.assignment.status, 'locked');
    assert.equal(resubmitRes.body.submission.revisionNumber, 4);

    // Admin reports overview, performance, and CSV export
    const overviewRes = await request(app)
      .get('/api/admin/reports/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.body.overview.totalDocuments >= 2);

    const perfRes = await request(app)
      .get('/api/admin/reports/staff-performance')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(perfRes.status, 200);
    assert.ok(perfRes.body.performance.length >= 2);

    const exportRes = await request(app)
      .get('/api/admin/reports/export')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(exportRes.status, 200);
    assert.ok(exportRes.text.includes('Onboarding Packet AcroForm'));

    // Admin inspects Staff A profile with actual PDFs, changed fields, and revisions
    const staffDetailRes = await request(app)
      .get(`/api/admin/staff/${staffAId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(staffDetailRes.status, 200);
    assert.equal(staffDetailRes.body.staff._id, staffAId);
    const staffAcroAssign = staffDetailRes.body.assignments.find(
      (a) => a._id === assignmentAId
    );
    assert.ok(staffAcroAssign);
    assert.equal(staffAcroAssign.hasWorkingFile, true);
    assert.equal(staffAcroAssign.hasSubmittedFile, true);
    assert.equal(staffAcroAssign.documentId.title, 'Onboarding Packet AcroForm');
    assert.ok(Array.isArray(staffAcroAssign.fields) && staffAcroAssign.fields.length === 6);

    const nameFieldState = staffAcroAssign.fields.find((f) => f.fieldName === 'employee_name');
    assert.ok(nameFieldState);
    assert.equal(nameFieldState.value, 'Alpha Tester Final');
    assert.ok(nameFieldState.changeCount >= 2);
    assert.ok(nameFieldState.changeHistory.length >= 2);

    const startDateFieldState = staffAcroAssign.fields.find((f) => f.fieldName === 'start_date');
    assert.ok(startDateFieldState);
    assert.equal(startDateFieldState.value, '2026-12-20');

    assert.ok(Array.isArray(staffAcroAssign.revisions) && staffAcroAssign.revisions.length >= 4);
    assert.equal(staffAcroAssign.revisions[0].filePath, undefined);
    assert.ok(staffDetailRes.body.recentActivity.some((l) => l.fieldChanges?.length > 0));

    // Admin streams Staff A's submitted, working, and revision PDFs directly
    const [submittedPdfRes, workingPdfRes, revPdfRes] = await Promise.all([
      request(app)
        .get(`/api/documents/${acroDocId}/pdf?assignmentId=${assignmentAId}&version=submitted`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get(`/api/documents/${acroDocId}/pdf?assignmentId=${assignmentAId}&version=working`)
        .set('Authorization', `Bearer ${adminToken}`),
      request(app)
        .get(`/api/documents/${acroDocId}/pdf?revisionId=${staffAcroAssign.revisions[0]._id}`)
        .set('Authorization', `Bearer ${adminToken}`),
    ]);
    assert.equal(submittedPdfRes.status, 200);
    assert.equal(submittedPdfRes.headers['content-type'], 'application/pdf');
    assert.equal(workingPdfRes.status, 200);
    assert.equal(workingPdfRes.headers['content-type'], 'application/pdf');
    assert.equal(revPdfRes.status, 200);
    assert.equal(revPdfRes.headers['content-type'], 'application/pdf');
  });

  it('automatically assigns any uploaded AcroForm PDF to every active staff member by default', async () => {
    const activeStaffCount = await User.countDocuments({ role: 'staff', status: 'active' });
    assert.ok(activeStaffCount >= 2);

    const acroBuffer = await buildEditableTestPdf();
    const autoUploadRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Default Auto-Assigned Policy PDF')
      .attach('file', acroBuffer, { filename: 'policy_auto.pdf', contentType: 'application/pdf' });

    assert.equal(autoUploadRes.status, 201);
    const autoDocId = autoUploadRes.body.document._id;
    createdDocIds.push(autoDocId);
    assert.equal(autoUploadRes.body.autoAssignedCount, activeStaffCount);

    const [staffAList, staffBList] = await Promise.all([
      request(app).get('/api/staff/documents').set('Authorization', `Bearer ${staffAToken}`),
      request(app).get('/api/staff/documents').set('Authorization', `Bearer ${staffBToken}`),
    ]);
    assert.ok(staffAList.body.items.some((i) => i.documentId === autoDocId));
    assert.ok(staffBList.body.items.some((i) => i.documentId === autoDocId));
  });

  it('stores, reads, deletes GridFS PDFs and falls back to GridFS when missing on local disk', async () => {
    const tempKey = `originals/test-gridfs-${Date.now()}.pdf`;
    const samplePdf = await buildFlatTestPdf();

    try {
      await writeGridFsFile(tempKey, samplePdf);

      const gridBuffer = await readGridFsFile(tempKey);
      assert.equal(Buffer.compare(gridBuffer, samplePdf), 0);

      // Even when running under the local driver, readPrivateFile falls back to GridFS if absent on disk
      const resolvedBuffer = await readPrivateFile(tempKey);
      assert.equal(Buffer.compare(resolvedBuffer, samplePdf), 0);

      await deleteGridFsFileIfExists(tempKey);

      await assert.rejects(
        () => readGridFsFile(tempKey),
        (err) => err.statusCode === 404
      );
    } finally {
      await deleteGridFsFileIfExists(tempKey);
    }
  });

  it('configures required fields on upload and update, syncs assignments, and enforces them on staff submit', async () => {
    const acroBuffer = await buildEditableTestPdf();

    // Inspect returns widget coordinates for upload-time visual PDF field selection
    const inspectReqRes = await request(app)
      .post('/api/admin/documents/inspect')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', acroBuffer, { filename: 'required_test.pdf', contentType: 'application/pdf' });
    assert.equal(inspectReqRes.status, 200);
    assert.ok(Array.isArray(inspectReqRes.body.inspection.fields[0]?.widgets));
    assert.ok(inspectReqRes.body.inspection.fields[0].widgets.length >= 1);

    const uploadRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Required Fields Enforcement PDF')
      .field('requiredFieldNames', JSON.stringify(['employee_name']))
      .attach('file', acroBuffer, { filename: 'required_test.pdf', contentType: 'application/pdf' });

    assert.equal(uploadRes.status, 201);
    const reqDocId = uploadRes.body.document._id;
    createdDocIds.push(reqDocId);

    // List endpoint reports requiredFieldsCount = 1
    const docsListRes = await request(app)
      .get('/api/admin/documents?q=Required+Fields+Enforcement+PDF')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(docsListRes.status, 200);
    const listed = docsListRes.body.items.find((d) => d._id === reqDocId);
    assert.ok(listed);
    assert.equal(listed.requiredFieldsCount, 1);

    // Super Admin updates required fields to employee_name + policy_agreed
    const updateReqRes = await request(app)
      .put(`/api/admin/documents/${reqDocId}/required-fields`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ requiredFieldNames: ['employee_name', 'policy_agreed'] });
    assert.equal(updateReqRes.status, 200);
    assert.equal(updateReqRes.body.requiredCount, 2);

    // Audit log records REQUIRED_FIELDS_UPDATED
    const actRes = await request(app)
      .get(`/api/admin/documents/${reqDocId}/activity`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(actRes.status, 200);
    assert.ok(actRes.body.logs.some((l) => l.action === 'REQUIRED_FIELDS_UPDATED'));

    // Both Staff A and Staff B receive updated requiredFieldsCount and fields endpoint
    const [listA, listB] = await Promise.all([
      request(app).get('/api/staff/documents').set('Authorization', `Bearer ${staffAToken}`),
      request(app).get('/api/staff/documents').set('Authorization', `Bearer ${staffBToken}`),
    ]);
    const reqAssignA = listA.body.items.find((i) => i.documentId === reqDocId);
    const reqAssignB = listB.body.items.find((i) => i.documentId === reqDocId);
    assert.ok(reqAssignA);
    assert.ok(reqAssignB);
    assert.equal(reqAssignA.requiredFieldsCount, 2);
    assert.equal(reqAssignB.requiredFieldsCount, 2);
    assert.equal(reqAssignB.requiredFilledCount, 0);

    // Staff read-only fields endpoint enforces ownership (403 for other staff) and returns masterFields
    const crossFields = await request(app)
      .get(`/api/staff/documents/${reqAssignB._id}/fields`)
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(crossFields.status, 403);

    const fieldsBRes = await request(app)
      .get(`/api/staff/documents/${reqAssignB._id}/fields`)
      .set('Authorization', `Bearer ${staffBToken}`);
    assert.equal(fieldsBRes.status, 200);
    assert.deepEqual(
      fieldsBRes.body.masterFields.filter((f) => f.isRequired).map((f) => f.fieldName).sort(),
      ['employee_name', 'policy_agreed']
    );

    const editorB = await request(app)
      .get(`/api/staff/documents/${reqAssignB._id}/editor`)
      .set('Authorization', `Bearer ${staffBToken}`);
    assert.equal(editorB.status, 200);
    const requiredNames = editorB.body.masterFields
      .filter((f) => f.isRequired)
      .map((f) => f.fieldName)
      .sort();
    assert.deepEqual(requiredNames, ['employee_name', 'policy_agreed']);

    // Submitting without required checkbox fails with 400
    const missingSubmit = await request(app)
      .post(`/api/staff/documents/${reqAssignB._id}/submit`)
      .set('Authorization', `Bearer ${staffBToken}`)
      .send({
        fieldValues: {
          employee_name: 'Beta Tester',
          policy_agreed: false,
        },
      });
    assert.equal(missingSubmit.status, 400);
    assert.ok(/policy_agreed|Policy Agreed/i.test(missingSubmit.body.message));

    // Submitting with both required fields filled succeeds (optional fields left blank)
    const okSubmit = await request(app)
      .post(`/api/staff/documents/${reqAssignB._id}/submit`)
      .set('Authorization', `Bearer ${staffBToken}`)
      .send({
        fieldValues: {
          employee_name: 'Beta Tester',
          policy_agreed: true,
        },
      });
    assert.equal(okSubmit.status, 200);
    assert.equal(okSubmit.body.assignment.status, 'locked');
  });

  it('filters documents by status and staffId and deletes a PDF with all associated copies and files', async () => {
    const acroBuffer = await buildEditableTestPdf();
    const uploadRes = await request(app)
      .post('/api/admin/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Deletable Filter Test PDF')
      .field('autoAssign', 'false')
      .attach('file', acroBuffer, { filename: 'deletable_filter.pdf', contentType: 'application/pdf' });
    assert.equal(uploadRes.status, 201);
    const delDocId = uploadRes.body.document._id;
    createdDocIds.push(delDocId);

    // Unassigned filter finds the new document before assignment
    const unassignedRes = await request(app)
      .get('/api/admin/documents?status=unassigned&q=Deletable+Filter+Test+PDF')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(unassignedRes.status, 200);
    assert.ok(unassignedRes.body.items.some((d) => d._id === delDocId));

    // Assign to Staff A only and save a draft (in_progress)
    const assignRes = await request(app)
      .post(`/api/admin/documents/${delDocId}/assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ staffIds: [staffAId] });
    assert.equal(assignRes.status, 201);
    const assignId = assignRes.body.newlyAssigned[0]._id;

    const draftRes = await request(app)
      .post(`/api/staff/documents/${assignId}/save-draft`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({ fieldValues: { employee_name: 'Temp Draft User' } });
    assert.equal(draftRes.status, 200);

    // Assigned, awaiting, attention, and staffId filters find the document
    const [assignedRes, awaitingRes, attentionRes, staffFilteredRes, wrongStaffRes] =
      await Promise.all([
        request(app)
          .get(`/api/admin/documents?status=assigned&staffId=${staffAId}`)
          .set('Authorization', `Bearer ${adminToken}`),
        request(app)
          .get('/api/admin/documents?status=awaiting&q=Deletable+Filter+Test+PDF')
          .set('Authorization', `Bearer ${adminToken}`),
        request(app)
          .get('/api/admin/documents?status=attention&q=Deletable+Filter+Test+PDF')
          .set('Authorization', `Bearer ${adminToken}`),
        request(app)
          .get(`/api/admin/documents?staffId=${staffAId}&q=Deletable+Filter+Test+PDF`)
          .set('Authorization', `Bearer ${adminToken}`),
        request(app)
          .get(`/api/admin/documents?staffId=${staffBId}&q=Deletable+Filter+Test+PDF`)
          .set('Authorization', `Bearer ${adminToken}`),
      ]);

    assert.ok(assignedRes.body.items.some((d) => d._id === delDocId));
    assert.ok(awaitingRes.body.items.some((d) => d._id === delDocId));
    assert.ok(attentionRes.body.items.some((d) => d._id === delDocId));
    assert.ok(staffFilteredRes.body.items.some((d) => d._id === delDocId));
    assert.equal(wrongStaffRes.body.items.length, 0);

    // Staff cannot delete documents
    const staffDeleteRes = await request(app)
      .delete(`/api/admin/documents/${delDocId}`)
      .set('Authorization', `Bearer ${staffAToken}`);
    assert.equal(staffDeleteRes.status, 403);

    const beforeOverview = await request(app)
      .get('/api/admin/reports/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    const beforeDocsCount = beforeOverview.body.overview.totalDocuments;

    // Super Admin deletes the PDF document
    const deleteRes = await request(app)
      .delete(`/api/admin/documents/${delDocId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.body.deletedDocumentId, delDocId);
    assert.equal(deleteRes.body.removedAssignmentsCount, 1);

    // Document & related assignment records are deleted, while audit log records DOCUMENT_DELETED
    const [docCount, assignCount, fieldCount, revCount, subCount, deleteLog] = await Promise.all([
      Document.countDocuments({ _id: delDocId }),
      DocumentAssignment.countDocuments({ documentId: delDocId }),
      DocumentField.countDocuments({ documentId: delDocId }),
      DocumentRevision.countDocuments({ documentId: delDocId }),
      DocumentSubmission.countDocuments({ documentId: delDocId }),
      ActivityLog.findOne({ documentId: delDocId, action: 'DOCUMENT_DELETED' }),
    ]);

    assert.equal(docCount, 0);
    assert.equal(assignCount, 0);
    assert.equal(fieldCount, 0);
    assert.equal(revCount, 0);
    assert.equal(subCount, 0);
    assert.ok(deleteLog);

    const getDeletedRes = await request(app)
      .get(`/api/admin/documents/${delDocId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(getDeletedRes.status, 404);

    const afterOverview = await request(app)
      .get('/api/admin/reports/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(afterOverview.body.overview.totalDocuments, beforeDocsCount - 1);
  });
});
