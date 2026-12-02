from django.urls import path, include
from django.views.generic import TemplateView

from aimtravel_site.apply.pricing import PREMIUM_JOB_ADD_ON, SELF_ARRANGED_PRICE, STANDARD_JOB_ADD_ON

from aimtravel_site.web.views import *
from aimtravel_site.web.favorites import favorites_page, remove_favorite, favorite_inquiry, export_favorites
from aimtravel_site.web.wat_registration import wat_2027_registration
from aimtravel_site.web.application_form_view import application_form_page, application_form_submit, application_form_session

from aimtravel_site.web.contact_inquiry import contact_captcha, contact_inquiry
from aimtravel_site.web.contact_links import viber_contact, viber_contact_card

urlpatterns = (
    path('kandidatstvane/', TemplateView.as_view(template_name='nav/wat_usa/application-guide.html'), name='application guide'),
    path(
        'cenata/',
        TemplateView.as_view(
            template_name='nav/wat_usa/price.html',
            extra_context={
                'self_arranged_price': SELF_ARRANGED_PRICE,
                'standard_job_add_on': STANDARD_JOB_ADD_ON,
                'premium_job_add_on': PREMIUM_JOB_ADD_ON,
            },
        ),
        name='program price',
    ),
    path('viber/', viber_contact, name='viber contact'),
    path('viber/contact.vcf', viber_contact_card, name='viber contact card'),
    path('contact-inquiry/captcha/', contact_captcha, name='contact captcha'),
    path('contact-inquiry/', contact_inquiry, name='contact inquiry'),
    path('application-form/', application_form_page, name='application form'),
    path('application-form/submit/', application_form_submit, name='application form submit'),
    path('application-form/session/', application_form_session, name='application form session'),
    path('wat-2027/registracia/', wat_2027_registration, name='wat 2027 registration'),
    path('rabotnioferti/lyubimi/', favorites_page, name='favorite offers'),
    path('rabotnioferti/lyubimi/remove/', remove_favorite, name='remove favorite'),
    path('rabotnioferti/lyubimi/zapitvane/', favorite_inquiry, name='favorite inquiry'),
    path('crm/offers/export/', export_favorites, name='export favorites'),
    # path('', CombinedView.as_view(), name='index'),
    path('under-construction/', under_construction, name='under-construction'),
    path('contacts/', contacts, name='contacts'),
    path('admin_panel/', admin_panel, name='admin panel'),
    path('wat_usa/', WatUsaView.as_view(), name='wat usa'),
    # path('wat_usa/', include([
    #     path('why_usa/', why_usa_tab, name='why usa'),
    #     path('who/', who_tab, name='who'),
    #     path('how/', how_tab, name='how'),
    #     path('price/', price_tab, name='price'),
    #     path('needed_docs', needed_docs, name='needed documents'),
    # ])),
    path('onlineservices/', online, name='online'),
    path('internship/', InternshipView.as_view(), name='internship'),
    path('h2b/', H2BView.as_view(), name='h2b-for-non-students'),
    path('rabotnioferti/', JobOfferListView.as_view(), name='offers'),
    path('offer/', include([
        path('add/', CreateOfferView.as_view(), name='add offer'),
        path('edit/<int:pk>/', EditOfferView.as_view(), name='edit offer'),
        path('delete/<int:pk>/', DeleteOfferView.as_view(), name='delete offer'),
        path('details/<int:pk>/', DetailsOfferView.as_view(), name='details offer'),
    ])),
    path('prices/', include([
        path('add/', CreatePriceView.as_view(), name='add price'),
        path('all/', DisplayPricesView.as_view(), name='prices'),
        path('edit/<int:pk>/', EditPriceView.as_view(), name='edit price'),
        path('delete/<int:pk>/', DeletePriceView.as_view(), name='delete price'),
        path('details/<int:pk>/', DetailsPriceView.as_view(), name='details price'),
    ])),
    path('services/', include([
        path('all/', DisplayAdditionalServicesView.as_view(), name='services'),
        path('add/', CreateServiceView.as_view(), name='add service'),
        path('edit/<int:pk>/', EditServiceView.as_view(), name='edit service'),
        path('delete/<int:pk>/', DeleteServiceView.as_view(), name='delete service'),
        path('details/<int:pk>/', DetailsServiceView.as_view(), name='details service'),
    ])),
    path('team/', AllEmployeeView.as_view(), name='team'),
    path('employer/', include([
        path('all/', AllCompanyView.as_view(), name='employers'),
        path('add/', CreateCompanyView.as_view(), name='add employer'),
        path('edit/<int:pk>/', EditCompanyView.as_view(), name='edit employer'),
        path('details/<int:pk>/', CompanyDetailView.as_view(), name='employer details'),
        path('delete/<int:pk>/', DeleteCompanyView.as_view(), name='delete employer'),
    ])),
    path('submit-form/', form_submission_view, name='form_submission'),
    path('offer-interest/', offer_lead_view, name='offer lead'),
)
