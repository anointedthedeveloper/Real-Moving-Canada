import TextField from '../forms/TextField.jsx';
import TextareaField from '../forms/TextareaField.jsx';
import PhotoField from '../forms/PhotoField.jsx';
import FormAlert from '../forms/FormAlert.jsx';
import Honeypot from '../forms/Honeypot.jsx';
import Button from '../common/Button.jsx';
import Icon from '../common/Icon.jsx';
import SectionHeader from '../common/SectionHeader.jsx';
import SuccessPanel from '../common/SuccessPanel.jsx';
import { useForm } from '../../hooks/useForm.js';
import { submitReview } from '../../services/formsService.js';
import { required, email, minLength, maxLength } from '../../utils/validation.js';
import { firstName } from '../../utils/format.js';

const schema = {
  name: required('Enter your name.'),
  email: [required('Enter your email address.'), email()],
  rating: required('Please choose a rating.'),
  body: [required('Tell us about your move.'), minLength(20), maxLength(2000)],
};

export default function HomeReviewForm() {
  const form = useForm({ initialValues: { name: '', email: '', rating: '', photo: null, body: '', _gotcha: '' }, schema });

  // The review database has no column for a photo yet, so it's a local preview
  // only — kept out of what actually gets sent and saved.
  const submit = ({ photo: _photo, ...values }) => submitReview(values);

  return (
    <section className="section tint" id="write-review" aria-labelledby="home-review-title">
      <div className="wrap narrow">
        <SectionHeader
          id="home-review-title" kicker="Moved with us?" title="Share your experience"
          text="Add your name, a photo and a few words about your move — your review helps other families and businesses plan theirs."
        />
        {form.status === 'success' ? (
          <SuccessPanel
            className="card card-pad" title={`Thank you, ${firstName(form.values.name)}!`}
            text="We’ve received your review and will publish it after our team reads it."
          />
        ) : (
          <form className="card card-pad" onSubmit={form.handleSubmit(submit)} noValidate>
            <div className="form-grid cols-2">
              <TextField label="Your name" autoComplete="name" maxLength={100} {...form.field('name')} />
              <TextField label="Email" type="email" autoComplete="email" maxLength={254} {...form.field('email')} />
            </div>
            <div className="form-grid cols-2 mt-1">
              <fieldset className={`field ${form.errors.rating ? 'has-error' : ''}`} data-field="rating">
                <legend className="field-label">Your rating</legend>
                <div className="stars-input">
                  {[5, 4, 3, 2, 1].map((n) => (
                    <label key={n} title={`${n} star${n > 1 ? 's' : ''}`}>
                      <input type="radio" name="rating" value={n} checked={Number(form.values.rating) === n} onChange={() => form.setValue('rating', n)} />
                      <Icon name="star" />
                      <span className="sr-only">{n} star{n > 1 ? 's' : ''}</span>
                    </label>
                  ))}
                </div>
                {form.errors.rating && <p className="field-error">{form.errors.rating}</p>}
              </fieldset>
              <PhotoField hint="Shown as a preview here — we’ll ask for it again when your review is published." onChange={(file) => form.setValue('photo', file)} />
            </div>
            <TextareaField
              className="mt-1" label="Your review" rows={5} maxLength={2000}
              hint="Between 20 and 2,000 characters. Reviews are published after our team reads them."
              placeholder="Tell others about your move — what went well, and what could be better."
              {...form.field('body')}
            />
            <Honeypot {...form.field('_gotcha')} />
            <FormAlert error={form.formError} />
            <div className="form-actions">
              <Button type="submit" loading={form.submitting}>Submit review</Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
