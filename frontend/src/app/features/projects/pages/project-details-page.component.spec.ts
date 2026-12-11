import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { ActivityService } from '../../activity/data-access/activity.service';
import { ProjectMemberService } from '../data-access/project-member.service';
import { ProjectService } from '../data-access/project.service';
import { TaskService } from '../../tasks/data-access/task.service';
import { ProjectDetailsPageComponent } from './project-details-page.component';
import { Project } from '../../../shared/models/project.model';

describe('ProjectDetailsPageComponent route reuse', () => {
  it('loads the new project and clears/ignores data from the previous project ID', () => {
    const paramMap = new BehaviorSubject(convertToParamMap({ projectId: '1' }));
    const firstProjectResponse = new Subject<Project>();
    const secondProjectResponse = new Subject<Project>();
    const thirdProjectResponse = new Subject<Project>();
    const projectService = {
      getById: vi.fn((id: number) => id === 1
        ? firstProjectResponse.asObservable()
        : id === 2 ? secondProjectResponse.asObservable() : thirdProjectResponse.asObservable()),
    };
    const taskService = {
      getForProject: vi.fn((projectId: number) => of({
        tasks: [{
          id: projectId * 10, project_id: projectId, title: `Task for ${projectId}`, description: null,
          status: 'todo' as const, priority: 'medium' as const, assigned_to: null, due_date: null,
          position: 1, created_at: null, updated_at: null,
        }],
        pagination: { currentPage: 1, pageSize: 10, totalItems: 1, totalPages: 1 },
      })),
      getById: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(),
    };
    const memberService = {
      getForProject: vi.fn((projectId: number) => of([{
        id: projectId, project_id: projectId, user_id: projectId + 100, name: `Member ${projectId}`,
        email: `member${projectId}@example.test`, role: 'member' as const, joined_at: null,
      }])),
      add: vi.fn(), remove: vi.fn(),
    };
    const activityService = { getForProject: vi.fn(() => of([])) };

    TestBed.configureTestingModule({
      imports: [ProjectDetailsPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: ProjectService, useValue: projectService },
        { provide: TaskService, useValue: taskService },
        { provide: ProjectMemberService, useValue: memberService },
        { provide: ActivityService, useValue: activityService },
        { provide: AuthService, useValue: { user: signal({ id: 7, email: 'owner@example.test', name: 'Owner' }), logout: vi.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(ProjectDetailsPageComponent);
    fixture.detectChanges();
    expect(projectService.getById).toHaveBeenCalledExactlyOnceWith(1);

    firstProjectResponse.next({
      id: 1, name: 'Project 1', description: 'First project', owner_id: 7, created_at: null, updated_at: null,
    });
    firstProjectResponse.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.tasks().map((task) => task.title)).toEqual(['Task for 1']);
    expect(fixture.componentInstance.members().map((member) => member.name)).toEqual(['Member 1']);

    paramMap.next(convertToParamMap({ projectId: '2' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.project()).toBeNull();
    expect(fixture.componentInstance.tasks()).toEqual([]);
    expect(fixture.componentInstance.members()).toEqual([]);
    expect(fixture.nativeElement.textContent).not.toContain('Project 1');
    expect(fixture.nativeElement.textContent).not.toContain('Task for 1');
    expect(fixture.nativeElement.textContent).not.toContain('Member 1');

    paramMap.next(convertToParamMap({ projectId: '3' }));
    fixture.detectChanges();

    thirdProjectResponse.next({
      id: 3, name: 'Project 3', description: 'Third project', owner_id: 7, created_at: null, updated_at: null,
    });
    thirdProjectResponse.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.project()?.id).toBe(3);
    expect(fixture.componentInstance.tasks().map((task) => task.title)).toEqual(['Task for 3']);
    expect(fixture.componentInstance.members().map((member) => member.name)).toEqual(['Member 3']);
    expect(fixture.nativeElement.textContent).toContain('Project 3');
    expect(fixture.nativeElement.textContent).toContain('Task for 3');
    expect(fixture.nativeElement.textContent).toContain('Member 3');

    secondProjectResponse.next({
      id: 2, name: 'Late Project 2', description: 'Stale response', owner_id: 7, created_at: null, updated_at: null,
    });
    secondProjectResponse.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.project()?.id).toBe(3);
    expect(fixture.componentInstance.tasks().map((task) => task.title)).toEqual(['Task for 3']);
    expect(fixture.componentInstance.members().map((member) => member.name)).toEqual(['Member 3']);
    expect(fixture.nativeElement.textContent).not.toContain('Late Project 2');
    expect(taskService.getForProject).toHaveBeenCalledTimes(2);
    expect(taskService.getForProject.mock.calls.map((call) => call[0])).toEqual([1, 3]);
    expect(memberService.getForProject).toHaveBeenCalledTimes(2);
    expect(memberService.getForProject.mock.calls.map((call) => call[0])).toEqual([1, 3]);

    fixture.destroy();
  });
});
