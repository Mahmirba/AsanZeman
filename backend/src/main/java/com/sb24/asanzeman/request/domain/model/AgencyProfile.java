package com.sb24.asanzeman.request.domain.model;

/**
 * An agency as Yaghut {@code customerDetailInfo} describes it (D61, SRS UC-AZS-7, step 4): what the admin sees after
 * «جستجو» and stores with «ثبت».
 *
 * @param nationalId the agency's national ID, as the admin searched for it
 * @param cif        its customer number in the bank: the identity its users log in with (D35)
 * @param name       its name
 * @param address    its address, if Yaghut has one
 * @param mobile     its contact number («شماره تماس»): Yaghut's {@code mobile}, if it has one (D63)
 */
public record AgencyProfile(String nationalId, String cif, String name, String address, String mobile) {
}
