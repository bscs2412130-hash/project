export type Role = 'student' | 'organizer' | 'super_admin';
export type ProfileStatus = 'pending' | 'active' | 'rejected' | 'suspended';

export interface University {
  id: string;
  name: string;
  email_domains: string[];
  logo_url: string | null;
  description: string | null;
  is_active: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface Profile {
  id: string;
  role: Role;
  status: ProfileStatus;
  full_name: string | null;
  student_id: string | null;
  university_id: string | null;
  society_name: string | null;
  contact_person: string | null;
  avatar_url: string | null;
  student_card_url: string | null;
  avatar_path?: string | null;
  student_document_path?: string | null;
  identity_document_type?: 'student_id_card' | 'cnic' | null;
  gender?: 'male' | 'female' | null;
  suspended_until?: string | null;
  suspension_reason?: string | null;
  pending_avatar_path?: string | null;
  pending_student_document_path?: string | null;
  pending_identity_document_type?: 'student_id_card' | 'cnic' | null;
  organizer_type?: 'university_society' | 'external_company' | null;
  identity_document_path?: string | null;
  rejected_at?: string | null;
  rejection_deadline?: string | null;
}

export type EventType = 'university_hosted' | 'society' | 'sponsored' | 'external';
export type EventStatus = 'draft' | 'published' | 'compound' | 'cancelled' | 'completed';

export interface EventRow {
  id: string;
  organizer_id: string;
  university_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  cover_url: string | null;
  event_type: EventType;
  status: EventStatus;
  venue: string;
  starts_at: string;
  ends_at: string;
  ticket_price: number;
  total_capacity: number;
  booked_seats: number;
  scanned_seats: number;
  booking_deadline: string;
  cancellation_cutoff: string;
  entry_sop: string | null;
  gender_restriction?: 'all' | 'female';
  universities?: { name: string };
  event_categories?: { name: string };
  profiles?: { society_name: string | null; full_name: string | null };
}

export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled' | 'checked_in' | 'refunded';

export interface Booking {
  id: string;
  booking_code: string;
  student_id: string;
  event_id: string;
  quantity: number;
  total_amount: number;
  status: BookingStatus;
  created_at: string;
  events?: EventRow;
  tickets?: Ticket[];
  payments?: Payment[];
  profiles?: { full_name: string | null; student_id: string | null; gender?: 'male' | 'female' | null };
}

export interface Ticket {
  id: string;
  ticket_code: string;
  booking_id: string;
  event_id: string;
  attendee_id: string | null;
  qr_token: string;
  seat_number: number | null;
  is_complimentary: boolean;
  status: 'valid' | 'used' | 'cancelled' | 'refunded' | 'revoked';
}

export type PaymentMethod = 'jazzcash' | 'easypaisa' | 'card';

export interface Payment {
  id: string;
  booking_id: string;
  student_id: string;
  transaction_id: string;
  amount: number;
  method: PaymentMethod;
  status: 'pending' | 'success' | 'failed';
  gateway_ref: string | null;
  created_at: string;
}

export interface Refund {
  id: string;
  booking_id: string;
  payment_id: string;
  student_id: string;
  amount: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  gateway_ref: string | null;
  refund_method?: 'jazzcash' | 'easypaisa' | 'bank' | null;
  refund_account_last4?: string | null;
  created_at: string;
}

export interface ComplimentaryTicket {
  id: string;
  event_id: string;
  issued_by: string;
  guest_name: string;
  guest_phone: string | null;
  guest_student_id: string | null;
  reason: 'faculty' | 'vip' | 'sponsor' | 'special_invitation';
  ticket_id: string | null;
  created_at: string;
  tickets?: { qr_token: string; ticket_code: string; status: string };
}

export interface FeedbackRow {
  id: string;
  event_id: string;
  student_id: string;
  vibe_rating: number;
  ambience_rating: number;
  overall_rating: number;
  suggestion: string | null;
  created_at: string;
}

export interface StudentReport {
  id: string;
  event_id: string | null;
  student_id: string;
  kind: 'complaint' | 'suggestion';
  body: string;
  created_at: string;
  profiles?: { full_name: string | null } | null;
  events?: { name: string } | null;
}
