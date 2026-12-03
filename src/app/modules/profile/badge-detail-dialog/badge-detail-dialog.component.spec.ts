import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { BadgeApiItem } from '../../../shared/interface/home.interface';
import { FeedbackService } from '../../../shared/services/feedback.service';
import { BadgeDetailDialogComponent } from './badge-detail-dialog.component';

function badge(partial: Partial<BadgeApiItem> & Pick<BadgeApiItem, 'id' | 'title'>): BadgeApiItem {
  return {
    key: partial.key ?? partial.id,
    description: partial.description ?? 'Desc',
    iconUrl: null,
    metricKey: 'total_reads',
    threshold: 10,
    earned: false,
    earnedAt: null,
    progress: 4,
    ...partial,
  };
}

describe('BadgeDetailDialogComponent', () => {
  let feedback: jasmine.SpyObj<Pick<FeedbackService, 'showSuccess' | 'showError'>>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<BadgeDetailDialogComponent>>;

  async function setup(item: BadgeApiItem): Promise<{
    component: BadgeDetailDialogComponent;
    fixture: ComponentFixture<BadgeDetailDialogComponent>;
  }> {
    feedback = jasmine.createSpyObj('FeedbackService', ['showSuccess', 'showError']);
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);

    await TestBed.configureTestingModule({
      imports: [BadgeDetailDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { badge: item } },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: FeedbackService, useValue: feedback },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(BadgeDetailDialogComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    return { component, fixture };
  }

  afterEach(() => TestBed.resetTestingModule());

  it('shows earned date and share for earned badges', async () => {
    const { fixture, component } = await setup(
      badge({
        id: 'b1',
        title: 'Primeira',
        earned: true,
        earnedAt: '2026-12-01T12:00:00.000Z',
        progress: 10,
        threshold: 10,
      })
    );
    const text = fixture.nativeElement.textContent as string;
    expect(component.earnedLabel).toContain('Conquistada em');
    expect(text).toContain('Compartilhar');
    expect(text).not.toContain('Faltam');
  });

  it('shows remaining progress for locked badges', async () => {
    const { fixture, component } = await setup(
      badge({ id: 'b2', title: 'Leitor', earned: false, progress: 3, threshold: 10 })
    );
    const text = fixture.nativeElement.textContent as string;
    expect(component.remainingLabel).toBe('Faltam 7 para desbloquear');
    expect(text).toContain('3/10');
    expect(text).not.toContain('Compartilhar');
  });

  it('falls back to Em progresso when there is no numeric threshold', async () => {
    const { component } = await setup(
      badge({ id: 'b3', title: 'Especial', earned: false, threshold: null, progress: null })
    );
    expect(component.remainingLabel).toBe('Em progresso');
  });
});
