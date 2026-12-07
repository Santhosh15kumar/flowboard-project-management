import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { ProjectService } from './project.service';

const API_URL = 'http://localhost:5000/api';
const project = { id: 9, name: 'Roadmap', description: null, owner_id: 3, created_at: null, updated_at: null };

describe('ProjectService', () => {
  let service: ProjectService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(ProjectService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists and retrieves projects using the expected GET routes', () => {
    let projects: unknown;
    service.getAll().subscribe((value) => (projects = value));
    const listRequest = http.expectOne(`${API_URL}/projects`);
    expect(listRequest.request.method).toBe('GET');
    listRequest.flush({ success: true, data: { projects: [project] } });
    expect(projects).toEqual([project]);

    let retrieved: unknown;
    service.getById(9).subscribe((value) => (retrieved = value));
    const detailRequest = http.expectOne(`${API_URL}/projects/9`);
    expect(detailRequest.request.method).toBe('GET');
    detailRequest.flush({ success: true, data: { project } });
    expect(retrieved).toEqual(project);
  });

  it('creates and updates with the supported project fields', () => {
    let created: unknown;
    const createBody = { name: 'Roadmap', description: 'Plan the launch' };
    service.create(createBody).subscribe((value) => (created = value));
    const createRequest = http.expectOne(`${API_URL}/projects`);
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.body).toEqual(createBody);
    createRequest.flush({ success: true, data: { project } });
    expect(created).toEqual(project);

    let updated: unknown;
    const updateBody = { name: 'Roadmap 2027', description: 'Revised plan' };
    service.update(9, updateBody).subscribe((value) => (updated = value));
    const updateRequest = http.expectOne(`${API_URL}/projects/9`);
    expect(updateRequest.request.method).toBe('PUT');
    expect(updateRequest.request.body).toEqual(updateBody);
    updateRequest.flush({ success: true, data: { project: { ...project, name: updateBody.name } } });
    expect((updated as typeof project).name).toBe(updateBody.name);
  });

  it('deletes a project and reports API envelope errors', () => {
    let completed = false;
    service.delete(9).subscribe(() => (completed = true));
    const request = http.expectOne(`${API_URL}/projects/9`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ success: true });
    expect(completed).toBe(true);

    let error: unknown;
    service.create({ name: 'Nope' }).subscribe({ error: (value: unknown) => (error = value) });
    http.expectOne(`${API_URL}/projects`).flush({ success: false, message: 'Project rejected' });
    expect((error as Error).message).toBe('Project rejected');
  });
});
